<?php

namespace App\Services;

use App\Models\Deal;
use App\Models\Payment;
use Carbon\Carbon;
use Illuminate\Support\Collection;

class InstallmentInterestService
{
    /**
     * Reconcile every deal with a saved installment plan. Only entries whose
     * scheduled date has arrived are created; future dates stay out of the ledger.
     */
    public function syncAllDue(): int
    {
        $changed = 0;

        Deal::query()
            ->whereNotNull('installment_start_date')
            ->whereNotNull('installment_months')
            ->whereNotNull('interest_rate')
            ->chunkById(100, function ($deals) use (&$changed) {
                foreach ($deals as $deal) {
                    $changed += $this->syncDeal($deal);
                }
            });

        return $changed;
    }

    /** Bring one deal's Interest rows in line with its saved plan and today's date. */
    public function syncDeal(Deal $deal): int
    {
        $expected = $this->dueEntries($deal);
        $changed = 0;

        $existing = $deal->payments()
            ->where('payment_type', 'Interest')
            ->get();

        foreach ($existing as $payment) {
            $date = $payment->paid_at?->toDateString();

            if (! $date || ! $expected->has($date)
                || round((float) $payment->amount, 2) !== $expected[$date]) {
                $payment->delete();
                $changed += 1;
            }
        }

        $present = $deal->payments()
            ->where('payment_type', 'Interest')
            ->get()
            ->map(fn (Payment $payment) => $payment->paid_at?->toDateString())
            ->filter()
            ->all();

        foreach ($expected as $date => $amount) {
            if (in_array($date, $present, true)) {
                continue;
            }

            Payment::create([
                'deal_id_local_id' => $deal->id,
                'payment_type' => 'Interest',
                'amount' => $amount,
                'paid_in' => 'Interest',
                'paid_at' => Carbon::parse($date.' 12:00:00'),
            ]);

            $changed += 1;
        }

        return $changed;
    }

    /** Dates are ascending, so the first future date ends the loop. */
    private function dueEntries(Deal $deal): Collection
    {
        $entries = collect();

        $start = $deal->installment_start_date;
        $months = (int) $deal->installment_months;
        $rate = (float) $deal->interest_rate;

        if (! $start || $months < 1 || $rate <= 0) {
            return $entries;
        }

        $balance = round(max(0, $deal->bill_total - $deal->countablePaidAmount()), 2);
        $perMonth = round((($balance * $rate) / 100) / $months, 2);

        if ($perMonth <= 0) {
            return $entries;
        }

        $today = Carbon::today();

        for ($offset = 1; $offset <= $months; $offset += 1) {
            $date = $this->interestDate($start->copy(), $offset);

            if ($date->toDateString() > $today->toDateString()) {
                break;
            }

            $entries->put($date->toDateString(), $perMonth);
        }

        return $entries;
    }

    /** First charge is in the month after the starting month, on start day + 1. */
    private function interestDate(Carbon $start, int $monthOffset): Carbon
    {
        $month = $start->copy()->startOfMonth()->addMonthsNoOverflow($monthOffset);
        $day = min($start->day + 1, $month->daysInMonth);

        return $month->day($day)->setTime(12, 0);
    }
}
