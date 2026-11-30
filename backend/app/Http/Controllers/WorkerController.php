<?php

namespace App\Http\Controllers;

use App\Models\Worker;
use Illuminate\Database\QueryException;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\ValidationException;

class WorkerController extends Controller
{
    private const SALARY_RULE = 'nullable|numeric|min:0|max:99999999.99|decimal:0,2';

    public function index(Request $request): JsonResponse
    {
        $query = Worker::withCount('expenses');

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

        $worker = Worker::create($validated);

        return response()->json($worker, 201);
    }

    public function show(Worker $worker): JsonResponse
    {
        return response()->json($worker->load('expenses'));
    }

    public function update(Request $request, Worker $worker): JsonResponse
    {
        $validated = $this->validateWorker($request, updating: true);

        $worker->update($validated);

        return response()->json($worker);
    }

    private function validateWorker(Request $request, bool $updating = false): array
    {
        if (!$request->hasAny(['first_name', 'last_name'])) {
            return $request->validate([
                'name' => $updating
                    ? 'sometimes|required|string|max:150'
                    : 'required|string|max:150',
                'salary' => self::SALARY_RULE,
            ]);
        }

        $validated = $request->validate([
            'first_name' => 'required|string|max:100',
            'last_name' => 'required|string|max:100',
            'salary' => self::SALARY_RULE,
        ]);

        if (mb_strlen($validated['first_name'].' '.$validated['last_name']) > 150) {
            throw ValidationException::withMessages([
                'last_name' => 'First and last name together may not exceed 150 characters.',
            ]);
        }

        return $validated;
    }

    public function destroy(Worker $worker): JsonResponse
    {
        try {
            $worker->delete();
            return response()->json(null, 204);
        } catch (QueryException) {
            return response()->json([
                'message' => 'Cannot delete worker because dependent records reference them.',
            ], 409);
        }
    }
}
