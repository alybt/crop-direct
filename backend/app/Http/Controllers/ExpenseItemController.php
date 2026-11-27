<?php

namespace App\Http\Controllers;

use App\Models\ExpenseItem;
use App\Support\ExpenseTotals;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class ExpenseItemController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        $query = ExpenseItem::with(['expense', 'worker']);
        if ($sellerId = $request->attributes->get('seller_id')) {
            $query->whereHas('expense.cycle', fn ($cycle) => $cycle->where('farmer_id', $sellerId));
        }

        if ($request->filled('expense_id')) {
            $query->where('expense_id', $request->expense_id);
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
            'expense_id' => 'required|exists:expenses,id',
            'worker_id' => 'nullable|exists:workers,id',
            'expense_date' => 'nullable|date',
            'category' => 'nullable|string|max:100',
            'description' => 'nullable|string',
            'qty' => 'nullable|numeric|min:0',
            'unit_price' => 'nullable|numeric|min:0',
            'total_amount' => 'nullable|numeric|min:0',
        ]);

        $qty = (float) ($validated['qty'] ?? 1);
        $unitPrice = (float) ($validated['unit_price'] ?? 0);
        $validated['qty'] = $qty;
        $validated['unit_price'] = $unitPrice;
        $validated['total_amount'] = array_key_exists('total_amount', $validated)
            ? (float) $validated['total_amount']
            : round($qty * $unitPrice, 2);

        $item = ExpenseItem::create($validated);
        ExpenseTotals::sync($item->expense->cycle_id);

        return response()->json($item->load(['expense', 'worker']), 201);
    }

    public function show(ExpenseItem $expenseItem): JsonResponse
    {
        return response()->json($expenseItem->load(['expense', 'worker']));
    }

    public function update(Request $request, ExpenseItem $expenseItem): JsonResponse
    {
        $validated = $request->validate([
            'expense_id' => 'sometimes|required|exists:expenses,id',
            'worker_id' => 'nullable|exists:workers,id',
            'expense_date' => 'nullable|date',
            'category' => 'nullable|string|max:100',
            'description' => 'nullable|string',
            'qty' => 'nullable|numeric|min:0',
            'unit_price' => 'nullable|numeric|min:0',
            'total_amount' => 'nullable|numeric|min:0',
        ]);

        $previousCycleId = $expenseItem->expense->cycle_id;
        $expenseItem->update($validated);

        if (array_key_exists('qty', $validated) || array_key_exists('unit_price', $validated)) {
            $expenseItem->total_amount = round(
                (float) $expenseItem->qty * (float) $expenseItem->unit_price,
                2,
            );
            $expenseItem->save();
        }

        ExpenseTotals::sync($previousCycleId);

        $newCycleId = $expenseItem->expense->cycle_id;

        if ($newCycleId !== $previousCycleId) {
            ExpenseTotals::sync($newCycleId);
        }

        return response()->json($expenseItem->load(['expense', 'worker']));
    }

    public function destroy(ExpenseItem $expenseItem): JsonResponse
    {
        $cycleId = $expenseItem->expense->cycle_id;
        $expenseItem->delete();
        ExpenseTotals::sync($cycleId);

        return response()->json(null, 204);
    }
}
