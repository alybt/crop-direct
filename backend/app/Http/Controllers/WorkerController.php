<?php

namespace App\Http\Controllers;

use App\Models\Worker;
use App\Support\PersonalName;
use Illuminate\Database\QueryException;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

class WorkerController extends Controller
{
    private const SALARY_RULE = 'nullable|numeric|min:0|max:99999999.99|decimal:0,2';

    public function index(Request $request): JsonResponse
    {
        $query = Worker::query();
        if ($branchId = $request->attributes->get('authorized_branch_id')) {
            $query->where('business_id', $request->attributes->get('authorized_business_id'))
                ->whereIn('id', DB::table('branch_workers')->where('branch_id', $branchId)->select('worker_id'));
        } elseif ($request->attributes->has('seller_id')) {
            $query->whereNull('business_id');
        }

        $query->withCount(['expenses' => fn ($expenses) => $expenses
            ->whereHas('cycle', fn ($cycle) => $cycle->where('branch_id', $branchId))]);

        if ($request->filled('search')) {
            $query->where('name', 'like', "%{$request->search}%");
        }

        if ($request->has('per_page')) {
            return response()->json($query->paginate((int) $request->per_page));
        }

        return response()->json($query->get());
    }

    public function store(Request $request): JsonResponse
    {
        $validated = $this->validateWorker($request);

        $worker = DB::transaction(function () use ($request, $validated) {
            $worker = Worker::create([...$validated, 'business_id' => $request->attributes->get('authorized_business_id')]);
            if ($branchId = $request->attributes->get('authorized_branch_id')) {
                DB::table('branch_workers')->insert(['branch_id' => $branchId, 'worker_id' => $worker->id]);
            }

            return $worker;
        });

        return response()->json($worker, 201);
    }

    public function show(Request $request, Worker $worker): JsonResponse
    {
        return response()->json($worker->load(['expenses' => fn ($expenses) => $expenses->whereHas('cycle', fn ($cycle) => $cycle->where('branch_id', $request->attributes->get('authorized_branch_id')))]));
    }

    public function update(Request $request, Worker $worker): JsonResponse
    {
        $validated = $this->validateWorker($request, $worker);

        $worker->update($validated);

        return response()->json($worker);
    }

    private function validateWorker(Request $request, ?Worker $worker = null): array
    {
        if (!$request->hasAny(['first_name', 'middle_name', 'last_name'])) {
            return $request->validate([
                'name' => $worker
                    ? 'sometimes|required|string|max:150'
                    : 'required|string|max:150',
                'salary' => self::SALARY_RULE,
            ]);
        }

        $middleOnly = $worker && !$request->hasAny(['first_name', 'last_name']);
        $nameRule = $middleOnly ? 'sometimes|required|string|max:100' : 'required|string|max:100';
        $validated = $request->validate([
            'first_name' => $nameRule,
            'middle_name' => 'nullable|string|max:100',
            'last_name' => $nameRule,
            'salary' => self::SALARY_RULE,
        ]);

        $first = $validated['first_name'] ?? $worker?->first_name;
        $middle = array_key_exists('middle_name', $validated) ? $validated['middle_name'] : $worker?->middle_name;
        $last = $validated['last_name'] ?? $worker?->last_name;
        if (mb_strlen(PersonalName::join($first, $middle, $last)) > 150) {
            throw ValidationException::withMessages([
                $middleOnly ? 'middle_name' : 'last_name' => 'The full name may not exceed 150 characters.',
            ]);
        }

        return $validated;
    }

    public function destroy(Request $request, Worker $worker): JsonResponse
    {
        try {
            if ($branchId = $request->attributes->get('authorized_branch_id')) {
                DB::table('branch_workers')->where('branch_id', $branchId)->where('worker_id', $worker->id)->delete();
            } else {
                $worker->delete();
            }
            return response()->json(null, 204);
        } catch (QueryException) {
            return response()->json([
                'message' => 'Cannot delete worker because dependent records reference them.',
            ], 409);
        }
    }
}
