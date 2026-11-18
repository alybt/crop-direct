<?php

namespace App\Support;

use App\Models\Cycle;
use App\Models\Expense;

/**
 * Keeps the legacy expense/cycle totals in sync with the new
 * expense -> expense_items structure. This lets older API clients and the
 * existing front-end continue to read `amount` and `total_puhunan` while the
 * detailed records are stored as line items.
 */
class ExpenseTotals
{
    public static function sync(int $cycleId): void
    {
        $expenses = Expense::with('items')->where('cycle_id', $cycleId)->get();

        $total = 0;

        foreach ($expenses as $expense) {
            if ($expense->items->isNotEmpty()) {
                $firstItem = $expense->items->first();

                $expense->amount = round((float) $expense->items->sum('total_amount'), 2);
                $expense->category = $expense->category ?: $firstItem->category;
                $expense->worker_id = $expense->worker_id ?: $firstItem->worker_id;
                $expense->expense_date = $expense->expense_date ?: $firstItem->expense_date;
            }

            $total += (float) $expense->amount;
            $expense->save();
        }

        $cycle = Cycle::find($cycleId);

        if ($cycle) {
            $cycle->total_puhunan = round($total, 2);
            $cycle->save();
        }
    }
}
