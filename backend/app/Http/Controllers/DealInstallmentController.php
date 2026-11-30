<?php

namespace App\Http\Controllers;

use App\Models\Deal;
use App\Models\DealInstallment;
use App\Models\Payment;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\ValidationException;

class DealInstallmentController extends Controller
{
    private const STATUSES = 'in:pending,paid,cancelled';

    public function index(Request $request): JsonResponse
    {
        $query = DealInstallment::query()->with(['deal', 'payment']);
        $query->whereHas('deal.offer', fn ($offer) => $offer->forParticipant($request->user()));

        if ($request->filled('deal_id')) {
            $query->where('deal_id', $request->deal_id);
        }

        if ($request->filled('status')) {
            $query->where('status', $request->status);
        }

        $query->orderBy('deal_id')->orderBy('installment_number');

        if ($request->has('per_page')) {
            return response()->json($query->paginate((int) $request->per_page));
        }

        return response()->json($query->get());
    }

    public function store(Request $request): JsonResponse
    {
        $validated = $request->validate($this->rules());

        $deal = Deal::findOrFail($validated['deal_id']);
        $amount = (float) $validated['amount'];
        $this->ensureBalanceAvailable($deal, $amount);

        $number = (int) $deal->installments()->max('installment_number') + 1;
        $validated['installment_number'] = $number;
        $validated['label'] = $validated['label'] ?? ($number === 1 ? 'Balance' : "Installment {$number}");
        $validated['status'] = 'pending';
        $validated['paid_amount'] = 0;
        unset($validated['paid_at'], $validated['payment_id']);

        $installment = DealInstallment::create($validated);

        return response()->json($installment->load(['deal', 'payment']), 201);
    }

    public function show(DealInstallment $dealInstallment): JsonResponse
    {
        return response()->json($dealInstallment->load(['deal', 'payment']));
    }

    public function update(Request $request, DealInstallment $dealInstallment): JsonResponse
    {
        $validated = $request->validate($this->rules(true));

        $deal = $dealInstallment->deal;
        $amount = array_key_exists('amount', $validated)
            ? (float) $validated['amount']
            : (float) $dealInstallment->amount;
        $paidAmount = array_key_exists('paid_amount', $validated)
            ? (float) $validated['paid_amount']
            : (float) $dealInstallment->paid_amount;

        if (array_key_exists('amount', $validated)) {
            $this->ensureBalanceAvailable($deal, $amount, $dealInstallment->id);
        }

        if ($paidAmount > $amount + 0.01) {
            throw ValidationException::withMessages([
                'paid_amount' => ['Paid amount cannot exceed the installment amount.'],
            ]);
        }

        $status = $validated['status'] ?? $dealInstallment->status;
        if ($status === 'paid') {
            $paymentId = $validated['payment_id'] ?? $dealInstallment->payment_id;
            if (! $paymentId) {
                throw ValidationException::withMessages([
                    'payment_id' => ['Link the payment that settled this installment.'],
                ]);
            }

            $payment = Payment::findOrFail($paymentId);
            if ((int) $payment->deal_id_local_id !== (int) $deal->id) {
                throw ValidationException::withMessages([
                    'payment_id' => ['The payment belongs to a different deal.'],
                ]);
            }

            $validated['paid_amount'] = $amount;
            $validated['paid_at'] = $validated['paid_at'] ?? now();
        }

        $dealInstallment->update($validated);

        return response()->json($dealInstallment->load(['deal', 'payment']));
    }

    public function destroy(DealInstallment $dealInstallment): JsonResponse
    {
        if ($dealInstallment->status === 'paid') {
            return response()->json(['message' => 'A paid installment cannot be deleted.'], 409);
        }

        $dealInstallment->delete();

        return response()->json(null, 204);
    }

    /** Validation shared by create and update; `partial` makes fields optional. */
    private function rules(bool $partial = false): array
    {
        $prefix = fn (string $rule) => $partial ? "sometimes|{$rule}" : $rule;

        $rules = [
            'label' => $prefix('nullable|string|max:100'),
            'amount' => $prefix('required|numeric|min:0.01|max:9999999999.99'),
            'paid_amount' => $prefix('nullable|numeric|min:0'),
            'due_date' => $prefix('nullable|date'),
            'status' => $prefix('nullable|'.self::STATUSES),
            'paid_at' => $prefix('nullable|date'),
            'payment_id' => $prefix('nullable|exists:payments,id'),
            'notes' => $prefix('nullable|string|max:2000'),
        ];

        if (! $partial) {
            $rules['deal_id'] = 'required|exists:deals,id';
        }

        return $rules;
    }

    /** Scheduled installments may cover the outstanding balance, but never exceed it. */
    private function ensureBalanceAvailable(Deal $deal, float $amount, ?int $exceptId = null): void
    {
        $outstanding = (float) $deal->grossValue() - $deal->countablePaidAmount();
        if ($outstanding <= 0.01) {
            throw ValidationException::withMessages([
                'amount' => ['This deal has no outstanding balance to schedule.'],
            ]);
        }

        $query = $deal->installments()->where('status', '!=', 'cancelled');
        if ($exceptId) {
            $query->where('id', '!=', $exceptId);
        }

        $scheduled = (float) $query->sum('amount');
        if ($scheduled + $amount <= $outstanding + 0.01) {
            return;
        }

        $remaining = round(max(0, $outstanding - $scheduled), 2);
        throw ValidationException::withMessages([
            'amount' => ["Only {$remaining} can still be scheduled as balance."],
        ]);
    }
}
