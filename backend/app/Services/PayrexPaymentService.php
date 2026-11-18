<?php

namespace App\Services;

use App\Models\Deal;
use App\Models\Payment;
use Payrex\Exceptions\SignatureVerificationException;
use Payrex\Exceptions\UnexpectedValueException;
use Payrex\PayrexClient;

class PayrexPaymentService
{
    private PayrexClient $client;

    public function __construct()
    {
        $this->client = new PayrexClient((string) config('services.payrex.secret'));
    }

    /**
     * Create a PayRex-hosted Checkout Session for one local payment row.
     */
    public function createCheckoutSession(
        Payment $payment,
        Deal $deal,
        float $amount,
        string $paymentType
    ): object {
        $metadata = [
            'deal_id' => (string) $deal->id,
            'payment_id' => (string) $payment->id,
            'payment_type' => $paymentType,
        ];

        $params = [
            'currency' => 'PHP',
            'customer_reference_id' => (string) $payment->id,
            'line_items' => [[
                'name' => "CropDirect deal #{$deal->id}",
                'description' => $paymentType,
                'amount' => $this->toCentavos($amount),
                'quantity' => 1,
            ]],
            'success_url' => $this->returnUrl('success', $payment, $deal),
            'cancel_url' => $this->returnUrl('cancel', $payment, $deal),
            'metadata' => $metadata,
        ];

        $methods = $this->paymentMethods();
        if ($methods !== []) {
            $params['payment_methods'] = $methods;
        }

        return $this->client->checkoutSessions->create($params);
    }

    public function retrieveCheckoutSession(string $sessionId): object
    {
        return $this->client->checkoutSessions->retrieve($sessionId);
    }

    public function retrievePaymentIntent(string $paymentIntentId): object
    {
        return $this->client->paymentIntents->retrieve($paymentIntentId);
    }

    /**
     * Refund a PayRex Payment. PayRex requires the Payment ID, not the
     * PaymentIntent ID, and amounts are always in centavos.
     */
    public function createRefund(string $paymentId, float $amount, array $metadata = []): object
    {
        $params = [
            'amount' => $this->toCentavos($amount),
            'currency' => 'PHP',
            'payment_id' => $paymentId,
            'reason' => 'requested_by_customer',
        ];

        if ($metadata !== []) {
            $params['metadata'] = $metadata;
        }

        return $this->client->refunds->create($params);
    }

    /**
     * Verify and decode a PayRex webhook. The SDK event parser only knows a
     * couple of resource types, so we verify the raw signature ourselves and
     * return the decoded payload as an array.
     *
     * @throws SignatureVerificationException
     * @throws UnexpectedValueException
     */
    public function constructEvent(string $payload, string $signature): array
    {
        $parts = [];

        foreach (explode(',', $signature) as $part) {
            $pair = explode('=', trim($part), 2);
            if (count($pair) === 2) {
                $parts[$pair[0]] = $pair[1];
            }
        }

        if (empty($parts['t'])) {
            throw new UnexpectedValueException('The PayRex signature is missing a timestamp.');
        }

        // Test-mode events populate `te`; live-mode events populate `li`.
        $candidates = array_values(array_filter([
            $parts['te'] ?? null,
            $parts['li'] ?? null,
        ], static fn ($value) => is_string($value) && $value !== ''));

        if ($candidates === []) {
            throw new UnexpectedValueException('The PayRex signature has no test or live signature.');
        }

        $expected = hash_hmac(
            'sha256',
            $parts['t'].'.'.$payload,
            (string) config('services.payrex.webhook_secret')
        );

        $valid = false;
        foreach ($candidates as $candidate) {
            if (hash_equals($expected, (string) $candidate)) {
                $valid = true;
                break;
            }
        }

        if (! $valid) {
            throw new SignatureVerificationException('The PayRex signature is invalid.');
        }

        $event = json_decode($payload, true);
        if (! is_array($event) || empty($event['id']) || empty($event['type'])) {
            throw new UnexpectedValueException('Invalid PayRex webhook payload.');
        }

        return $event;
    }

    private function toCentavos(float $amount): int
    {
        return (int) round($amount * 100);
    }

    /**
     * @return array<int, string>
     */
    private function paymentMethods(): array
    {
        $configured = config('services.payrex.payment_methods');

        return array_values(array_filter(array_map(
            'trim',
            explode(',', (string) $configured)
        )));
    }

    private function returnUrl(string $status, Payment $payment, Deal $deal): string
    {
        $configured = config("services.payrex.{$status}_url");
        $base = $configured
            ? str_replace(
                ['{id}', '{deal_id}', '{payment_id}'],
                [(string) $deal->id, (string) $deal->id, (string) $payment->id],
                (string) $configured
            )
            : rtrim((string) config('app.frontend_url'), '/')."/deals/{$deal->id}";

        if (str_contains($base, 'payrex=')) {
            return $base;
        }

        $query = 'payrex='.$status;
        if (! str_contains($base, 'payment_id=')) {
            $query .= '&payment_id='.$payment->id;
        }

        return $base.(str_contains($base, '?') ? '&' : '?').$query;
    }
}
