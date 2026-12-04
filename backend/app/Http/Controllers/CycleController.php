<?php

namespace App\Http\Controllers;

use App\Models\Cycle;
use App\Support\BranchAccess;
use App\Models\StatusChangeLog;
use Carbon\CarbonImmutable;
use Illuminate\Database\QueryException;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

class CycleController extends Controller
{
    private const SCHEDULE_FIELDS = ['starting_date', 'end_date', 'date_from', 'date_to'];

    private const RELATIONS = [
        'crop.variety',
        'crops.variety',
        'farmer',
        'calculator',
        'farmPlanting:id,branch_id,business_id,batch_label',
    ];

    private const DETAIL_RELATIONS = [
        'crop.variety',
        'crops.variety',
        'farmer',
        'calculator',
        'farmPlanting:id,branch_id,business_id,batch_label',
        'expenses.worker',
        'expenses.items.worker',
        'results',
        'stocks.listings.components.stock.cycle.crop',
        'stocks.localBuys',
        'metrics',
        'profitShares',
        'productionStages',
    ];

    private function rules(bool $creating): array
    {
        return [
            'crop_id' => $creating ? 'required|exists:crops,id' : 'sometimes|required|exists:crops,id',
            'farmer_id' => $creating ? 'required|exists:users,id' : 'sometimes|required|exists:users,id',
            'tree_count' => 'nullable|integer|min:1',
            'crops' => 'nullable|array',
            'crops.*' => 'array',
            'crops.*.crop_id' => 'required|integer|exists:crops,id',
            'crops.*.quantity' => 'nullable|integer|min:0',
            'total_puhunan' => 'nullable|numeric|min:0',
            'status' => 'nullable|string|max:50',
            'target_profit' => 'nullable|numeric|min:0',
            'length_days' => 'nullable|integer|min:0',
            'starting_date' => 'sometimes|required|date_format:Y-m-d|after_or_equal:1000-01-01',
            'end_date' => 'sometimes|required|date_format:Y-m-d|after_or_equal:1000-01-01',
            'stage' => 'nullable|string|max:50',
            'date_from' => 'sometimes|required|date_format:Y-m-d|after_or_equal:1000-01-01',
            'date_to' => 'sometimes|required|date_format:Y-m-d|after_or_equal:1000-01-01',
        ];
    }

    /**
     * Keep the new planning fields and the older date_from/date_to pair
     * consistent so either shape can be used by API clients.
     */
    private function normalizeSchedule(array $data, ?Cycle $cycle = null): array
    {
        unset($data['length_days']);
        if ($cycle && !array_intersect(self::SCHEDULE_FIELDS, array_keys($data))) {
            return $data;
        }

        foreach (['starting_date' => 'date_from', 'end_date' => 'date_to'] as $field => $alias) {
            if (isset($data[$field], $data[$alias]) && $data[$field] !== $data[$alias]) {
                throw ValidationException::withMessages([$alias => 'The planned date fields must agree.']);
            }
        }

        $start = $data['starting_date'] ?? $data['date_from']
            ?? ($cycle?->starting_date ?? $cycle?->date_from)?->toDateString();
        $end = $data['end_date'] ?? $data['date_to']
            ?? ($cycle?->end_date ?? $cycle?->date_to)?->toDateString();
        $errors = [];
        if (!$start) {
            $errors['starting_date'] = 'Enter the planned cycle start date.';
        }
        if (!$end) {
            $errors['end_date'] = 'Enter the planned cycle end date.';
        } elseif ($start && $end < $start) {
            $errors[isset($data['date_to']) && !isset($data['end_date']) ? 'date_to' : 'end_date'] =
                'Planned cycle end date must be on or after the planned cycle start date.';
        }
        if ($errors) {
            throw ValidationException::withMessages($errors);
        }

        return [
            ...$data,
            'starting_date' => $start,
            'date_from' => $start,
            'end_date' => $end,
            'date_to' => $end,
            'length_days' => (int) CarbonImmutable::parse($start, 'UTC')
                ->diffInDays(CarbonImmutable::parse($end, 'UTC')) + 1,
        ];
    }

    /**
     * Store the per-crop quantities when the client sends them. Legacy clients
     * only send crop_id/tree_count, so keep their single pivot row in sync
     * without dropping crops that were added through the pivot API.
     */
    private function syncCrops(Cycle $cycle, array $validated, bool $creating): void
    {
        if (array_key_exists('crops', $validated)) {
            $crops = [];
            foreach ($validated['crops'] as $row) {
                $crops[$row['crop_id']] = ['quantity' => $row['quantity'] ?? null];
            }
            $cycle->crops()->sync($crops);

            return;
        }

        if (
            $cycle->crop_id
            && ($creating
                || array_key_exists('crop_id', $validated)
                || array_key_exists('tree_count', $validated))
        ) {
            $cycle->crops()->syncWithoutDetaching([
                $cycle->crop_id => ['quantity' => $cycle->tree_count],
            ]);
        }
    }

    public function index(Request $request): JsonResponse
    {
        $query = Cycle::with(self::RELATIONS);
        if ($sellerId = $request->attributes->get('seller_id')) {
            $query->whereNull('branch_id')->where('farmer_id', $sellerId);
        }
        if ($branchId = $request->attributes->get('authorized_branch_id')) {
            $query->where('branch_id', $branchId);
        } elseif ($request->attributes->has('branch_ids')) {
            $query->whereIn('branch_id', $request->attributes->get('branch_ids'));
        }

        if ($request->filled('farmer_id')) {
            $query->where('farmer_id', $request->farmer_id);
        }

        if ($request->filled('crop_id')) {
            $cropId = (int) $request->crop_id;
            $query->where(function ($cycles) use ($cropId) {
                $cycles->where('crop_id', $cropId)
                    ->orWhereHas('crops', fn ($crops) => $crops->whereKey($cropId));
            });
        }

        if ($request->filled('status')) {
            $query->where('status', $request->status);
        }

        if ($request->filled('stage')) {
            $query->where('stage', $request->stage);
        }

        if ($request->has('per_page')) {
            return response()->json($query->paginate((int) $request->per_page));
        }

        return response()->json($query->get());
    }

    public function store(Request $request): JsonResponse
    {
        $validated = $this->normalizeSchedule($request->validate($this->rules(true)));
        $branchId = $request->attributes->get('authorized_branch_id');
        if ($branchId) {
            abort_if(count($validated['crops'] ?? []) > 1
                || (isset($validated['crops'][0]) && (int) $validated['crops'][0]['crop_id'] !== (int) $validated['crop_id']),
                422, 'Choose one crop for the branch production cycle.');
            $validated['branch_id'] = $branchId;
            $validated['farmer_id'] = $request->user()->id;
        }
        $validated['stage'] ??= 'planning';
        $cycle = DB::transaction(function () use ($validated, $branchId, $request) {
            if ($branchId) {
                BranchAccess::requireOperator($request->user(), $branchId, lock: true);
            }
            $cycle = Cycle::create($validated);
            $this->syncCrops($cycle, $validated, true);

            return $cycle;
        });

        return response()->json($cycle->load(self::RELATIONS), 201);
    }

    public function show(Cycle $cycle): JsonResponse
    {
        return response()->json($cycle->load(self::DETAIL_RELATIONS));
    }

    public function update(Request $request, Cycle $cycle): JsonResponse
    {
        if ($request->has('farmer_id') && (string) $request->input('farmer_id') !== (string) $cycle->farmer_id) {
            abort_unless($request->user('sanctum')?->role === 'admin', 403);
        }

        $validated = $request->validate($this->rules(false));

        // Do not overwrite an existing stage with the default when the client
        // only updates unrelated fields.
        if (! $request->filled('stage')) {
            unset($validated['stage']);
        }

        $cycle = DB::transaction(function () use ($cycle, $request, $validated) {
            $cycle = Cycle::query()->lockForUpdate()->findOrFail($cycle->id);
            $sellerId = $request->attributes->get('seller_id');
            abort_if($sellerId !== null && $cycle->farmer_id !== $sellerId, 404);
            if ($cycle->branch_id) {
                BranchAccess::requireOperator($request->user(), (int) $cycle->branch_id, lock: true);
                abort_if(count($validated['crops'] ?? []) > 1
                    || (isset($validated['crops'][0]) && (int) $validated['crops'][0]['crop_id'] !== (int) ($validated['crop_id'] ?? $cycle->crop_id)),
                    422, 'Choose one crop for the branch production cycle.');
            }
            $validated = $this->normalizeSchedule($validated, $cycle);

            if ($cycle->productionStages()->exists()) {
                if (isset($validated['stage']) && $validated['stage'] !== $cycle->stage) {
                    throw ValidationException::withMessages(['stage' => 'Change the production stage through the production timeline.']);
                }
                if (array_key_exists('status', $validated) && $validated['status'] !== $cycle->status
                    && $validated['status'] !== 'archived') {
                    throw ValidationException::withMessages(['status' => 'Update cycle progress through the production timeline.']);
                }
            }

            $cycle->update($validated);
            $this->syncCrops($cycle, $validated, false);

            return $cycle;
        }, 3);

        return response()->json($cycle->load(self::RELATIONS));
    }

    public function destroy(Cycle $cycle): JsonResponse
    {
        try {
            $cycle->delete();
            return response()->json(['message' => 'Cycle soft-deleted successfully.'], 200);
        } catch (QueryException $e) {
            return response()->json([
                'message' => 'Cannot delete cycle because dependent records exist.',
                'error' => $e->getMessage()
            ], 409);
        }
    }

    public function trashed(): JsonResponse
    {
        return response()->json(Cycle::onlyTrashed()->with(self::RELATIONS)->get());
    }

    public function restore(int $id): JsonResponse
    {
        $cycle = Cycle::onlyTrashed()->findOrFail($id);
        $cycle->restore();

        return response()->json(['message' => 'Cycle restored successfully.', 'cycle' => $cycle]);
    }

    public function forceDelete(int $id): JsonResponse
    {
        try {
            $cycle = Cycle::withTrashed()->findOrFail($id);
            $cycle->forceDelete();
            return response()->json(null, 204);
        } catch (QueryException $e) {
            return response()->json([
                'message' => 'Cannot permanently delete cycle because dependent records exist.',
                'error' => $e->getMessage()
            ], 409);
        }
    }

    public function updateStatus(Request $request, Cycle $cycle): JsonResponse
    {
        $user = $request->user('sanctum');
        abort_unless($user && $user->role === 'admin', 403, 'Only administrators can change cycle status.');

        $validated = $request->validate([
            'status' => ['required', 'string', Rule::in(['planning', 'ongoing', 'harvest', 'completed', 'ended', 'archived', 'cancelled'])],
            'note' => ['nullable', 'string', 'max:500'],
        ]);

        $oldStatus = $cycle->status ?? 'ongoing';
        $newStatus = $validated['status'];

        if ($oldStatus !== $newStatus) {
            $cycle->update(['status' => $newStatus]);
            StatusChangeLog::create([
                'entity_type' => 'cycle',
                'entity_id' => $cycle->id,
                'old_status' => $oldStatus,
                'new_status' => $newStatus,
                'changed_by' => $user->id,
                'note' => $validated['note'] ?? null,
            ]);
        }

        return response()->json($cycle->fresh(self::RELATIONS));
    }

    public function statusLogs(Request $request, Cycle $cycle): JsonResponse
    {
        $user = $request->user('sanctum');
        abort_unless($user && $user->role === 'admin', 403, 'Only administrators can view status logs.');

        $logs = StatusChangeLog::with('changedBy:id,first_name,middle_name,last_name,email')
            ->where('entity_type', 'cycle')
            ->where('entity_id', $cycle->id)
            ->orderByDesc('created_at')
            ->get();

        return response()->json($logs);
    }
}
