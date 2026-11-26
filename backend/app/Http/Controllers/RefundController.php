<?php

namespace App\Http\Controllers;

use App\Models\Deal;
use App\Models\Payment;
use App\Models\Refund;
use App\Services\PayrexPaymentService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Validator;
use Throwable;

class RefundController extends Controller
{
    public function __construct(private readonly PayrexPaymentService $payrex)
    {
    }

    /**
     * Buyer asks the manager to return the payment after cancellation or after
     * the whole lot was refused and returned. The buyer can choose a full
     * refund, a percentage, or an exact amount; older clients may simply send
     * `amount` and keep the previous behavior.
     */
    public function requestRefund(Request $request, Deal $deal): JsonResponse
    {
        if ($guard = $this->cancelledGuard($deal)) {
            return $guard;
        }

        $validator = Validator::make($request->all(), [
            'amount' => 'nullable|numeric|min:0.01',
            'refund_type' => 'nullable|string|in:full,percentage,custom',
            'refund_percentage' => 'nullable|numeric|min:0.01|max:100|required_if:refund_type,percentage',
            'reason' => 'nullable|string|max:2000',
        ]);

        $validator->after(function ($validator) use ($request) {
            if (
                strtolower((string) $request->input('refund_type')) === 'custom'
                && ! $request->filled('amount')
            ) {
                $validator->errors()->add('amount', 'Enter the exact amount to refund.');
            }
        });

        $validated = $validator->validate();
        $type = strtolower((string) ($validated['refund_type'] ?? ''));
        $amount = $this->resolveRefundAmount($deal, $validated);

        $refund = Refund::firstOrCreate(
            ['deal_id' => $deal->id],
            [
                'amount' => $amount,
                'status' => 'requested',
                'reason' => $validated['reason'] ?? null,
                'refund_type' => $type !== '' ? $type : null,
                'refund_percentage' => $type === 'percentage'
                    ? (float) $validated['refund_percentage']
                    : null,
                'requested_at' => now(),
            ]
        );

        if ($refund->status === 'refunded') {
            return response()->json([
                'message' => 'This downpayment has already been refunded.',
            ], 409);
        }

        // Allow the buyer to change the chosen option before the manager acts.
        // The original reason stays untouched so repeat requests stay idempotent.
        if ($type !== '') {
            $refund->update([
                'amount' => $amount,
                'refund_type' => $type,
                'refund_percentage' => $type === 'percentage'
                    ? (float) $validated['refund_percentage']
                    : null,
            ]);
        }

        return response()->json(
            $refund->load('deal'),
            $refund->wasRecentlyCreated ? 201 : 200
        );
    }

    /**
     * Manager records the actual refund. When `via_payrex` is set and the
     * original payment was collected through PayRex, the resolved amount is
     * also issued through PayRex. Otherwise it is only recorded locally.
     */
    public function refund(Request $request, Deal $deal): JsonResponse
    {
        if ($guard = $this->cancelledGuard($deal)) {
            return $guard;
        }

        $validator = Validator::make($request->all(), [
            'amount' => 'nullable|numeric|min:0.01',
            'refund_type' => 'nullable|string|in:full,percentage,custom',
            'refund_percentage' => 'nullable|numeric|min:0.01|max:100|required_if:refund_type,percentage',
            'refunded_at' => 'nullable|date',
            'refund_note' => 'nullable|string|max:2000',
            'via_payrex' => 'nullable|boolean',
        ]);

        $validator->after(function ($validator) use ($request) {
            $type = strtolower((string) $request->input('refund_type'));

            if (($type === '' || $type === 'custom') && ! $request->filled('amount')) {
                $validator->errors()->add('amount', 'The amount field is required.');
            }
        });

        $validated = $validator->validate();
        $type = strtolower((string) ($validated['refund_type'] ?? ''));
        $amount = $this->resolveRefundAmount($deal, $validated);

        if ($amount === null || $amount <= 0) {
            return response()->json([
                'message' => 'There is no payment on this deal to refund.',
            ], 422);
        }

        $payrexRefundId = null;
        $payrexStatus = null;

        if (! empty($validated['via_payrex'])) {
            $payment = $this->payrexPayment($deal);

            if (! $payment) {
                return response()->json([
                    'message' => 'This deal has no successful PayRex payment to refund.',
                ], 422);
            }

            try {
                $gatewayRefund = $this->payrex->createRefund(
                    (string) $payment->payrex_payment_id,
                    $amount,
                    ['deal_id' => (string) $deal->id]
                );

                $payrexRefundId = $gatewayRefund->id ?? null;
                $payrexStatus = $gatewayRefund->status ?? 'pending';
            } catch (Throwable $exception) {
                return response()->json([
                    'message' => 'PayRex could not issue the refund.',
                    'error' => $exception->getMessage(),
                ], 502);
            }
        }

        $refund = Refund::updateOrCreate(
            ['deal_id' => $deal->id],
            [
                'amount' => $amount,
                'status' => 'refunded',
                'refunded_at' => $validated['refunded_at'] ?? now(),
                'refund_note' => $validated['refund_note'] ?? null,
                'refund_type' => $type !== '' ? $type : null,
                'refund_percentage' => $type === 'percentage'
                    ? (float) $validated['refund_percentage']
                    : null,
                'payrex_refund_id' => $payrexRefundId,
                'payrex_status' => $payrexStatus,
            ]
        );

        return response()->json($refund->load('deal'));
    }

    private function cancelledGuard(Deal $deal): ?JsonResponse
    {
        if (! in_array($deal->status, ['cancelled', 'returned'], true)) {
            return response()->json([
                'message' => 'Refunds are only available after cancellation or a returned lot.',
            ], 422);
        }

        return null;
    }

    /**
     * Full and percentage refunds use everything the buyer actually paid.
     * Pending, expired and failed checkouts do not count as money received.
     */
    private function totalPaidAmount(Deal $deal): float
    {
        $uncounted = ['pending', 'expired', 'failed'];

        return (float) $deal->payments
            ->filter(function (Payment $payment) use ($uncounted): bool {
                $status = strtolower((string) $payment->payment_status);

                return $status === '' || ! in_array($status, $uncounted, true);
            })
            ->sum('amount');
    }

    /**
     * Resolve the final amount from the chosen option. Payloads without a
     * `refund_type` keep the previous behavior verbatim.
     */
    private function resolveRefundAmount(Deal $deal, array $validated): ?float
    {
        $type = strtolower((string) ($validated['refund_type'] ?? ''));

        if ($type === 'full' || $type === 'percentage') {
            $base = $this->totalPaidAmount($deal);

            if ($type === 'full') {
                return round($base, 2);
            }

            return round($base * (float) ($validated['refund_percentage'] ?? 0) / 100, 2);
        }

        return isset($validated['amount'])
            ? round((float) $validated['amount'], 2)
            : $this->downpaymentAmount($deal);
    }

    private function downpaymentAmount(Deal $deal): ?float
    {
        $payment = $deal->payments()
            ->whereRaw('LOWER(payment_type) LIKE ?', ['%down%'])
            ->first();

        return $payment ? (float) $payment->amount : null;
    }

    /**
     * Return the most recent successful PayRex payment that has the Payment ID
     * required by the PayRex refund API.
     */
    private function payrexPayment(Deal $deal): ?Payment
    {
        return $deal->payments()
            ->where('payment_status', 'succeeded')
            ->whereNotNull('payrex_payment_id')
            ->latest('paid_at')
            ->first();
    }
}
