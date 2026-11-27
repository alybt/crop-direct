<?php

namespace App\Services;

use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;
use RuntimeException;

class SmsService
{
    /**
     * Send a text message through the configured SMS provider.
     *
     * The driver is selected with SMS_DRIVER in .env (smsgate | semaphore | log),
     * so switching providers never requires code changes. When the selected
     * provider has no credentials configured, the message is written to the
     * Laravel log instead, which keeps local development and demo accounts usable.
     */
    public function send(string $phone, string $message): void
    {
        $number = $this->normalize($phone);
        $driver = config('verification.sms.driver', 'semaphore');

        if ($driver === 'smsgate' && $this->smsGateConfigured()) {
            $this->sendViaSmsGate($number, $message);

            return;
        }

        if ($driver === 'semaphore' && config('services.semaphore.api_key')) {
            $this->sendViaSemaphore($number, $message);

            return;
        }

        Log::info("CropDirect SMS (log driver) to {$number}: {$message}");
    }

    protected function sendViaSemaphore(string $number, string $message): void
    {
        $response = Http::asForm()->timeout(10)->post(config('services.semaphore.endpoint'), [
            'apikey' => config('services.semaphore.api_key'),
            'number' => $number,
            'message' => $message,
            'sendername' => config('services.semaphore.sender_name'),
        ]);

        if ($response->failed()) {
            Log::error('Semaphore SMS request failed', [
                'status' => $response->status(),
                'body' => $response->body(),
            ]);

            throw new RuntimeException('The SMS could not be sent. Please try again shortly.');
        }
    }

    protected function sendViaSmsGate(string $number, string $message): void
    {
        $payload = [
            'textMessage' => ['text' => $message],
            'phoneNumbers' => [$this->e164($number)],
        ];

        if (config('services.smsgate.device_id')) {
            $payload['deviceId'] = config('services.smsgate.device_id');
        }

        if (config('services.smsgate.sim_number') !== null && config('services.smsgate.sim_number') !== '') {
            $payload['simNumber'] = (int) config('services.smsgate.sim_number');
        }

        $request = Http::timeout(10)->acceptJson();

        // A JWT bearer token takes precedence over basic auth credentials.
        if (config('services.smsgate.token')) {
            $request = $request->withToken(config('services.smsgate.token'));
        } else {
            $request = $request->withBasicAuth(
                config('services.smsgate.username'),
                config('services.smsgate.password'),
            );
        }

        $response = $request->post(config('services.smsgate.url'), $payload);

        if ($response->failed()) {
            Log::error('SMSGate SMS request failed', [
                'status' => $response->status(),
                'body' => $response->body(),
            ]);

            throw new RuntimeException('The SMS could not be sent. Please try again shortly.');
        }
    }

    protected function smsGateConfigured(): bool
    {
        return (bool) (config('services.smsgate.token')
            || (config('services.smsgate.username') && config('services.smsgate.password')));
    }

    /** Convert a normalized 639XXXXXXXXX number to E.164 (+639XXXXXXXXX). */
    public function e164(string $phone): string
    {
        $number = $this->normalize($phone);

        return str_starts_with($number, '+') ? $number : '+'.$number;
    }

    /** Convert 09XXXXXXXXX / +639XXXXXXXXX to Semaphore's 639XXXXXXXXX format. */
    public function normalize(string $phone): string
    {
        $digits = preg_replace('/\D+/', '', $phone) ?? '';

        if (strlen($digits) === 11 && str_starts_with($digits, '63')) {
            return $digits;
        }

        if (strlen($digits) === 11 && str_starts_with($digits, '0')) {
            return '63'.substr($digits, 1);
        }

        if (strlen($digits) === 10 && str_starts_with($digits, '9')) {
            return '63'.$digits;
        }

        return $digits;
    }

    /** Common formats to try when looking a number up in the database. */
    public function candidates(string $phone): array
    {
        $normalized = $this->normalize($phone);
        $local = strlen($normalized) === 12 && str_starts_with($normalized, '63')
            ? '0'.substr($normalized, 2)
            : null;

        return array_values(array_unique(array_filter(
            [$normalized, trim($phone), $local],
            fn ($value) => is_string($value) && $value !== '',
        )));
    }

    public function mask(string $phone): string
    {
        $number = $this->normalize($phone);

        if (strlen($number) < 7) {
            return $phone;
        }

        return '+63 9•• ••• '.substr($number, -4);
    }
}
