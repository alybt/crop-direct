<?php

namespace App\Http\Controllers;

use App\Models\Worker;
use Illuminate\Database\QueryException;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class WorkerController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        $query = Worker::query();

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
        $validated = $request->validate([
            'name' => 'required|string|max:150',
            'salary' => 'nullable|numeric|min:0',
        ]);

        $worker = Worker::create($validated);

        return response()->json($worker, 201);
    }

    public function show(Worker $worker): JsonResponse
    {
        return response()->json($worker->load('expenses'));
    }

    public function update(Request $request, Worker $worker): JsonResponse
    {
        $validated = $request->validate([
            'name' => 'sometimes|required|string|max:150',
            'salary' => 'nullable|numeric|min:0',
        ]);

        $worker->update($validated);

        return response()->json($worker);
    }

    public function destroy(Worker $worker): JsonResponse
    {
        try {
            $worker->delete();
            return response()->json(null, 204);
        } catch (QueryException $e) {
            return response()->json([
                'message' => 'Cannot delete worker because dependent records reference them.',
                'error' => $e->getMessage()
            ], 409);
        }
    }
}
