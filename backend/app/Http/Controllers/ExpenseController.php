<?php

namespace App\Http\Controllers;

use App\Models\Expense;
use App\Models\ExpenseItem;
use App\Support\ExpenseTotals;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

class ExpenseController extends Controller
{
    private const RELATIONS = ['cycle', 'worker', 'items.worker'];

    private function rules(bool $creating): array
    {
        return [
            'cycle_id' => $creating ? 'required|exists:cycles,id' : 'sometimes|required|exists:cycles,id',
            'supplier_name' => 'nullable|string|max:150',
            'date' => 'nullable|date',
            'notes' => 'nullable|string',
            'stage' => 'nullable|string|max:50',
            // Legacy fields, still accepted by older clients.
            'category' => 'nullable|string|max:100',
            'worker_id' => 'nullable|exists:workers,id',
            'amount' => 'nullable|numeric|min:0',
            'expense_date' => 'nullable|date',
            'input_date' => 'nullable|date',
            'items' => 'nullable|array',
            'items.*.worker_id' => 'nullable|exists:workers,id',
            'items.*.expense_date' => 'nullable|date',
            'items.*.category' => 'nullable|string|max:100',
            'items.*.description' => 'nullable|string',
            'items.*.qty' => 'nullable|numeric|min:0',
            'items.*.unit_price' => 'nullable|numeric|min:0',
            'items.*.total_amount' => 'nullable|numeric|min:0',
        ];
    }

    public function index(Request $request): JsonResponse
    {
        $query = Expense::with(self::RELATIONS);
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

        if ($request->filled('stage')) {
            $query->where('stage', $request->stage);
        }

        if ($request->filled('supplier_name')) {
            $query->where('supplier_name', $request->supplier_name);
        }

        if ($request->has('per_page')) {
            return response()->json($query->paginate((int) $request->per_page));
        }

        return response()->json($query->get());
    }

    public function store(Request $request): JsonResponse
    {
        $validated = $request->validate($this->rules(true));
        $items = $validated['items'] ?? [];
        unset($validated['items']);

        if (empty($items) && ! array_key_exists('amount', $validated)) {
            throw ValidationException::withMessages([
                'amount' => 'An amount or at least one expense item is required.',
            ]);
        }

        $expense = DB::transaction(function () use ($validated, $items) {
            $header = array_merge([
                'amount' => 0,
                'input_date' => now(),
            ], $validated);

            $header['date'] = $header['date'] ?? ($header['expense_date'] ?? now()->toDateString());
            $header['expense_date'] = $header['expense_date'] ?? $header['date'];

            $expense = Expense::create($header);
            $this->storeItems($expense, $items);
            ExpenseTotals::sync((int) $expense->cycle_id);

            return $expense->fresh()->load(self::RELATIONS);
        });

        return response()->json($expense, 201);
    }

    public function show(Expense $expense): JsonResponse
    {
        return response()->json($expense->load(self::RELATIONS));
    }

    public function update(Request $request, Expense $expense): JsonResponse
    {
        $validated = $request->validate($this->rules(false));
        $items = $validated['items'] ?? null;
        unset($validated['items']);

        $previousCycleId = (int) $expense->cycle_id;

        DB::transaction(function () use ($expense, $validated, $items, $previousCycleId) {
            $expense->update($validated);

            if ($items !== null) {
                $expense->items()->delete();
                $this->storeItems($expense, $items);
            }

            ExpenseTotals::sync($previousCycleId);

            $newCycleId = (int) $expense->cycle_id;

            if ($newCycleId !== $previousCycleId) {
                ExpenseTotals::sync($newCycleId);
            }
        });

        return response()->json($expense->fresh()->load(self::RELATIONS));
    }

    public function destroy(Expense $expense): JsonResponse
    {
        $cycleId = (int) $expense->cycle_id;
        $expense->delete();
        ExpenseTotals::sync($cycleId);

        return response()->json(null, 204);
    }

    /**
     * Convert the submitted lines into expense_items. When a client posts the
     * legacy single-amount shape, one item is created so every expense also
     * exists in the new detailed structure.
     */
    private function storeItems(Expense $expense, array $items): void
    {
        if (empty($items)) {
            $items = [[
                'worker_id' => $expense->worker_id,
                'expense_date' => $expense->expense_date,
                'category' => $expense->category,
                'description' => $expense->notes,
                'qty' => 1,
                'unit_price' => $expense->amount,
                'total_amount' => $expense->amount,
            ]];
        }

        foreach ($items as $item) {
            $qty = (float) ($item['qty'] ?? 1);
            $unitPrice = (float) ($item['unit_price'] ?? 0);

            ExpenseItem::create(array_merge($item, [
                'expense_id' => $expense->id,
                'qty' => $qty,
                'unit_price' => $unitPrice,
                'total_amount' => array_key_exists('total_amount', $item)
                    ? (float) $item['total_amount']
                    : round($qty * $unitPrice, 2),
                'expense_date' => $item['expense_date'] ?? $expense->expense_date,
            ]));
        }
    }
}
