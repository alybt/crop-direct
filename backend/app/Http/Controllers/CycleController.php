<?php

namespace App\Http\Controllers;

use App\Models\Cycle;
use Illuminate\Database\QueryException;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class CycleController extends Controller
{
    private const RELATIONS = ['crop', 'crops', 'farmer', 'calculator'];

    private const DETAIL_RELATIONS = [
        'crop',
        'crops',
        'farmer',
        'calculator',
        'expenses.worker',
        'expenses.items.worker',
        'results',
        'stocks.listings',
        'stocks.localBuys',
        'metrics',
        'profitShares',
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
            'starting_date' => 'nullable|date',
            'end_date' => 'nullable|date|after_or_equal:starting_date',
            'stage' => 'nullable|string|max:50',
            'date_from' => 'nullable|date',
            'date_to' => 'nullable|date|after_or_equal:date_from',
        ];
    }

    /**
     * Keep the new planning fields and the older date_from/date_to pair
     * consistent so either shape can be used by API clients.
     */
    private function normalize(array $data): array
    {
        $start = $data['starting_date'] ?? ($data['date_from'] ?? null);
        $end = $data['end_date'] ?? ($data['date_to'] ?? null);

        if ($start && empty($data['starting_date'])) {
            $data['starting_date'] = $start;
        }
        if ($end && empty($data['end_date'])) {
            $data['end_date'] = $end;
        }
        if ($start && empty($data['date_from'])) {
            $data['date_from'] = $start;
        }
        if ($end && empty($data['date_to'])) {
            $data['date_to'] = $end;
        }
        if (! empty($data['starting_date']) && ! empty($data['end_date']) && empty($data['length_days'])) {
            $data['length_days'] = (int) now()->parse($data['starting_date'])
                ->diffInDays(now()->parse($data['end_date']));
        }
        if (empty($data['stage'])) {
            $data['stage'] = 'planning';
        }

        return $data;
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
            $query->where('farmer_id', $sellerId);
        }
        if ($request->attributes->has('branch_manager_ids')) {
            $query->whereIn('farmer_id', $request->attributes->get('branch_manager_ids'));
        }

        if ($request->filled('farmer_id')) {
            $query->where('farmer_id', $request->farmer_id);
        }

        if ($request->filled('crop_id')) {
            $query->where('crop_id', $request->crop_id);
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
        $validated = $this->normalize($request->validate($this->rules(true)));
        $cycle = Cycle::create($validated);
        $this->syncCrops($cycle, $validated, true);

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

        $validated = $this->normalize($request->validate($this->rules(false)));

        // Do not overwrite an existing stage with the default when the client
        // only updates unrelated fields.
        if (! $request->filled('stage') && ! $request->filled('starting_date') && ! $request->filled('end_date')) {
            unset($validated['stage']);
        }

        $cycle->update($validated);
        $this->syncCrops($cycle, $validated, false);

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
}
