<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

/**
 * Existing databases have expenses in the old flat shape. Give each of them
 * one expense_item so the new detailed structure is complete, and mirror the
 * old date range into the new cycle planning columns.
 */
return new class extends Migration
{
    public function up(): void
    {
        DB::table('expenses')
            ->whereNotExists(function ($query) {
                $query->select(DB::raw(1))
                    ->from('expense_items')
                    ->whereColumn('expense_items.expense_id', 'expenses.id');
            })
            ->orderBy('id')
            ->each(function ($expense) {
                DB::table('expense_items')->insert([
                    'expense_id' => $expense->id,
                    'worker_id' => $expense->worker_id,
                    'expense_date' => $expense->expense_date ?? $expense->date,
                    'category' => $expense->category,
                    'description' => $expense->notes,
                    'qty' => 1,
                    'unit_price' => $expense->amount,
                    'total_amount' => $expense->amount,
                ]);
            });

        DB::table('cycles')
            ->whereNull('starting_date')
            ->orderBy('id')
            ->each(function ($cycle) {
                DB::table('cycles')->where('id', $cycle->id)->update([
                    'starting_date' => $cycle->date_from,
                    'end_date' => $cycle->date_to,
                    'length_days' => $cycle->date_from && $cycle->date_to
                        ? (int) now()->parse($cycle->date_from)->diffInDays(now()->parse($cycle->date_to))
                        : null,
                    'stage' => $cycle->stage ?? 'planning',
                ]);
            });
    }

    public function down(): void
    {
        // Backfilled rows are ordinary records; no automatic reversal.
    }
};
