<?php

namespace App\Http\Controllers;

use App\Models\Deal;
use App\Models\PayrexEvent;
use App\Models\Payment;
use App\Models\Refund;
use App\Services\PayrexPaymentService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Payrex\Exceptions\SignatureVerificationException;
use Payrex\Exceptions\UnexpectedValueException;
use Throwable;

class PayrexController extends Controller
{
    public function __construct(private readonly PayrexPaymentService $payrex)
    {
    }

    /**
     * Create a hosted PayRex Checkout Session for a deal payment.
     */
    public function checkout(Request $request, Deal $deal): JsonResponse
    {
        abort_unless(in_array($request->user()->activeRole(), ['admin', 'buyer'], true), 403);
        if (! config('services.payrex.secret')) {
            return response()->json(['message' => 'PayRex is not configured on the server.'], 503);
        }

        if (in_array($deal->status, ['completed', 'cancelled', 'returned'], true)) {
            return response()->json([
                'message' => 'Payments cannot be started for a completed, cancelled, or returned deal.',
            ], 422);
        }

        $validated = $request->validate([
            'amount' => 'required|numeric|min:20|max:59999999.99',
            'payment_type' => 'nullable|string|max:50',
        ]);

        $paymentType = $validated['payment_type'] ?: 'Downpayment';
        $amount = (float) $validated['amount'];

        $payment = Payment::create([
            'deal_id_local_id' => $deal->id,
            'payment_type' => $paymentType,
            'amount' => $amount,
            'paid_in' => 'PayRex',
            'currency' => 'PHP',
            'payment_status' => 'pending',
            'payrex_status' => 'pending',
        ]);

        try {
            $session = $this->payrex->createCheckoutSession($payment, $deal, $amount, $paymentType);
        } catch (Throwable $exception) {
            $payment->update([
                'payment_status' => 'failed',
                'payrex_status' => 'failed',
                'failure_reason' => $exception->getMessage(),
            ]);

            return response()->json([
                'message' => 'Could not start the PayRex checkout.',
                'error' => $exception->getMessage(),
            ], 502);
        }

        $payment->update([
            'payrex_checkout_id' => $this->value($session, 'id'),
            'payrex_status' => $this->value($session, 'status') ?: 'pending',
        ]);

        return response()->json([
            'url' => $this->value($session, 'url'),
            'checkout_id' => $this->value($session, 'id'),
            'payment_id' => $payment->id,
        ], 201);
    }

    /**
     * Frontend fallback after the buyer returns from Checkout. The webhook is
     * authoritative, but this makes the result visible even if it is delayed.
     */
    public function confirm(Payment $payment): JsonResponse
    {
        if (! config('services.payrex.secret')) {
            return response()->json(['message' => 'PayRex is not configured on the server.'], 503);
        }

        if (! $payment->payrex_checkout_id) {
            return response()->json([
                'message' => 'This payment has no PayRex checkout session.',
            ], 422);
        }

        try {
            $session = $this->payrex->retrieveCheckoutSession($payment->payrex_checkout_id);
        } catch (Throwable $exception) {
            return response()->json([
                'message' => 'Could not verify the PayRex checkout.',
                'error' => $exception->getMessage(),
            ], 502);
        }

        $intent = $this->toArray($this->value($session, 'payment_intent'));
        $intentId = $this->extractId($intent)
            ?: $this->extractId($this->value($session, 'payment_intent'));
        $intentData = $intent;

        if ($intentId) {
            try {
                $intentData = $this->toArray($this->payrex->retrievePaymentIntent((string) $intentId));
            } catch (Throwable) {
                // A delayed API read should not hide a completed checkout.
            }
        }

        $status = $this->value($intentData, 'status');
        $sessionStatus = $this->value($session, 'status');

        if ($status === 'succeeded' || $sessionStatus === 'completed') {
            $this->markPaid($payment, $intentData ?: ['id' => $intentId]);
        }

        $payment->refresh();

        return response()->json($payment->deal->load([
            'offer.buyer',
            'offer.listing.stock.cycle.crop',
            'adjustments',
            'dealInspections',
            'payments',
            'refund',
        ]));
    }

    /**
     * Verify and idempotently apply PayRex webhook events.
     */
    public function webhook(Request $request): JsonResponse
    {
        if (! config('services.payrex.webhook_secret')) {
            return response()->json(['message' => 'PayRex webhook is not configured.'], 503);
        }

        try {
            $event = $this->payrex->constructEvent(
                $request->getContent(),
                (string) $request->header('Payrex-Signature')
            );
        } catch (SignatureVerificationException|UnexpectedValueException) {
            return response()->json(['message' => 'Invalid PayRex signature.'], 400);
        }

        $recorded = PayrexEvent::firstOrCreate(
            ['id' => $event['id']],
            [
                'type' => $event['type'],
                'payload' => $event,
            ]
        );

        if ($recorded->processed_at) {
            return response()->json(['received' => true]);
        }

        $this->handleEvent($event);
        $recorded->update(['processed_at' => now()]);

        return response()->json(['received' => true]);
    }

    private function handleEvent(array $event): void
    {
        $resource = $event['data']['resource'] ?? [];

        switch ($event['type']) {
            case 'payment_intent.succeeded':
                $this->markIntentPaid($resource);
                break;

            case 'checkout_session.expired':
                Payment::where('payrex_checkout_id', $resource['id'] ?? null)
                    ->update([
                        'payment_status' => 'expired',
                        'payrex_status' => $resource['status'] ?? 'expired',
                        'failure_reason' => 'The PayRex checkout session expired.',
                    ]);
                break;

            case 'refund.created':
            case 'refund.updated':
                $this->handleRefundEvent($resource);
                break;
        }
    }

    private function markIntentPaid(array $intent): void
    {
        $localPaymentId = $intent['metadata']['payment_id'] ?? null;

        $payment = $localPaymentId ? Payment::find($localPaymentId) : null;
        if (! $payment && ! empty($intent['id'])) {
            $payment = Payment::where('payrex_payment_intent_id', $intent['id'])->first();
        }

        if (! $payment) {
            return;
        }

        $this->markPaid($payment, $intent);
    }

    private function markPaid(Payment $payment, array $resource): void
    {
        $intentId = $resource['id'] ?? $payment->payrex_payment_intent_id;
        $paymentId = $this->extractId($resource['latest_payment'] ?? null)
            ?: $payment->payrex_payment_id;

        $payment->update([
            'payment_status' => 'succeeded',
            'payrex_payment_intent_id' => $intentId,
            'payrex_payment_id' => $paymentId,
            'payrex_status' => $resource['status'] ?? 'succeeded',
            'paid_at' => now(),
            'failure_reason' => null,
        ]);

        $this->syncDealStatus($payment->deal);
    }

    private function handleRefundEvent(array $resource): void
    {
        $refund = ! empty($resource['id'])
            ? Refund::where('payrex_refund_id', $resource['id'])->first()
            : null;

        if (! $refund && ! empty($resource['payment_id'])) {
            $payment = Payment::where('payrex_payment_id', $resource['payment_id'])->first();
            if ($payment) {
                $refund = Refund::where('deal_id', $payment->deal_id_local_id)->first();
            }
        }

        if (! $refund) {
            return;
        }

        $gatewayStatus = strtolower((string) ($resource['status'] ?? ''));
        $succeeded = in_array($gatewayStatus, ['succeeded', 'successful', 'completed'], true);

        $refund->update([
            'status' => $succeeded ? 'refunded' : $refund->status,
            'payrex_status' => $resource['status'] ?? null,
            'refunded_at' => $succeeded ? ($refund->refunded_at ?? now()) : $refund->refunded_at,
        ]);
    }

    private function syncDealStatus(Deal $deal): void
    {
        if (in_array($deal->status, ['completed', 'cancelled', 'returned'], true)) {
            return;
        }

        $paid = $deal->payments()
            ->where(function ($query) {
                $query->whereNull('payment_status')
                    ->orWhereIn('payment_status', ['recorded', 'succeeded']);
            })
            ->sum('amount');

        $price = (float) ($deal->agreed_price_per_kg ?: $deal->agree_price_per_kg ?: 0);
        $quantity = (float) ($deal->offer?->listing?->quantity_kg ?? 0);
        $gross = $price * $quantity;

        if ($gross > 0 && $paid >= $gross - 0.01) {
            $deal->update(['status' => 'completed']);

            return;
        }

        if ($deal->status === 'pending_downpayment') {
            $deal->update(['status' => 'locked']);
        }
    }

    private function toArray(mixed $value): array
    {
        if (is_array($value)) {
            return $value;
        }

        if (is_object($value)) {
            return json_decode(json_encode($value) ?: '[]', true) ?: [];
        }

        return [];
    }

    private function value(mixed $source, string $key): mixed
    {
        if (is_array($source)) {
            return $source[$key] ?? null;
        }

        if (is_object($source)) {
            return $source->{$key} ?? null;
        }

        return null;
    }

    private function extractId(mixed $value): ?string
    {
        if (is_string($value) && $value !== '') {
            return $value;
        }

        $id = $this->value($value, 'id');

        return is_scalar($id) && (string) $id !== '' ? (string) $id : null;
    }
}
