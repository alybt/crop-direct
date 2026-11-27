<?php

namespace App\Http\Controllers;

use App\Models\Expense;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class ExpenseController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        $query = Expense::with(['cycle', 'worker']);
        if ($sellerId = $request->attributes->get('seller_id')) {
            $query->whereHas('cycle', fn ($cycle) => $cycle->where('farmer_id', $sellerId));
        }

        if ($request->filled('cycle_id')) {
            $query->where('cycle_id', $request->cycle_id);
        }

        if ($request->filled('worker_id')) {
            $query->where('worker_id', $request->worker_id);
        }

        if ($request->filled('category')) {
            $query->where('category', $request->category);
        }

        if ($request->has('per_page')) {
            return response()->json($query->paginate((int) $request->per_page));
        }

        return response()->json($query->get());
    }

    public function store(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'cycle_id' => 'required|exists:cycles,id',
            'category' => 'nullable|string|max:100',
            'worker_id' => 'nullable|exists:workers,id',
            'amount' => 'required|numeric|min:0',
            'expense_date' => 'nullable|date',
            'input_date' => 'nullable|date',
        ]);

        if (empty($validated['input_date'])) {
            $validated['input_date'] = now();
        }

        $expense = Expense::create($validated);

        return response()->json($expense->load(['cycle', 'worker']), 201);
    }

    public function show(Expense $expense): JsonResponse
    {
        return response()->json($expense->load(['cycle', 'worker']));
    }

    public function update(Request $request, Expense $expense): JsonResponse
    {
        $validated = $request->validate([
            'cycle_id' => 'sometimes|required|exists:cycles,id',
            'category' => 'nullable|string|max:100',
            'worker_id' => 'nullable|exists:workers,id',
            'amount' => 'sometimes|required|numeric|min:0',
            'expense_date' => 'nullable|date',
            'input_date' => 'nullable|date',
        ]);

        $expense->update($validated);

        return response()->json($expense->load(['cycle', 'worker']));
    }

    public function destroy(Expense $expense): JsonResponse
    {
        $expense->delete();

        return response()->json(null, 204);
    }
}
