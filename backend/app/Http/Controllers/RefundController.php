<?php

namespace App\Http\Controllers;

use App\Models\Deal;
use App\Models\Refund;
use App\Services\PayrexPaymentService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Throwable;

class RefundController extends Controller
{
    public function __construct(private readonly PayrexPaymentService $payrex)
    {
    }

    /**
     * Buyer asks the manager to return the downpayment after cancellation or
     * after the whole lot was refused and returned.
     */
    public function requestRefund(Request $request, Deal $deal): JsonResponse
    {
        abort_unless(in_array($request->user()->activeRole(), ['admin', 'buyer'], true), 403);
        if ($guard = $this->cancelledGuard($deal)) {
            return $guard;
        }

        $validated = $request->validate([
            'amount' => 'nullable|numeric|min:0.01',
            'reason' => 'nullable|string|max:2000',
        ]);

        $refund = Refund::firstOrCreate(
            ['deal_id' => $deal->id],
            [
                'amount' => $validated['amount'] ?? $this->downpaymentAmount($deal),
                'status' => 'requested',
                'reason' => $validated['reason'] ?? null,
                'requested_at' => now(),
            ]
        );

        if ($refund->status === 'refunded') {
            return response()->json([
                'message' => 'This downpayment has already been refunded.',
            ], 409);
        }

        return response()->json(
            $refund->load('deal'),
            $refund->wasRecentlyCreated ? 201 : 200
        );
    }

    /**
     * Manager records the actual downpayment refund. When `via_payrex` is set
     * and the original downpayment was collected through PayRex, the refund is
     * also issued through PayRex. Otherwise it is only recorded locally.
     */
    public function refund(Request $request, Deal $deal): JsonResponse
    {
        abort_unless($request->user()->activeRole() === 'admin' || $request->user()->actingAsSeller(), 403);
        if ($guard = $this->cancelledGuard($deal)) {
            return $guard;
        }

        $validated = $request->validate([
            'amount' => 'required|numeric|min:0.01',
            'refunded_at' => 'nullable|date',
            'refund_note' => 'nullable|string|max:2000',
            'via_payrex' => 'nullable|boolean',
        ]);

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
                $refund = $this->payrex->createRefund(
                    (string) $payment->payrex_payment_id,
                    (float) $validated['amount'],
                    ['deal_id' => (string) $deal->id]
                );

                $payrexRefundId = $refund->id ?? null;
                $payrexStatus = $refund->status ?? 'pending';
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
                'amount' => $validated['amount'],
                'status' => 'refunded',
                'refunded_at' => $validated['refunded_at'] ?? now(),
                'refund_note' => $validated['refund_note'] ?? null,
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
    private function payrexPayment(Deal $deal): ?\App\Models\Payment
    {
        return $deal->payments()
            ->where('payment_status', 'succeeded')
            ->whereNotNull('payrex_payment_id')
            ->latest('paid_at')
            ->first();
    }
}
