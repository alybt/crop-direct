<?php

namespace App\Services;

use App\Mail\VerificationCodeMail;
use App\Models\User;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

class VerificationService
{
    public function __construct(private SmsService $sms) {}

    /**
     * Start a verification challenge and send a code on each requested channel.
     * A phone channel without a stored number is sent only once the number is supplied.
     *
     * @param  array<int, string>  $channels
     * @return array{token: string, challenge: array<string, mixed>, codes: array<string, string>}
     */
    public function createChallenge(User $user, array $channels, string $purpose): array
    {
        $token = Str::random(48);
        $challenge = [
            'user_id' => $user->id,
            'purpose' => $purpose,
            'channels' => array_values($channels),
            'phone' => $user->phone,
            'phone_required' => in_array('phone', $channels, true) && ! $user->phone,
            'sent_at' => [],
        ];

        $this->putChallenge($token, $challenge);

        $codes = [];
        foreach ($channels as $channel) {
            if ($channel === 'phone' && ! $user->phone) {
                continue;
            }

            $code = $this->sendCode($token, $challenge, $channel, $user, $user->phone);
            if ($code !== null) {
                $codes[$channel] = $code;
            }
        }

        return ['token' => $token, 'challenge' => $challenge, 'codes' => $codes];
    }

    /** @return array<string, mixed>|null */
    public function getChallenge(string $token): ?array
    {
        return Cache::get($this->challengeKey($token));
    }

    public function userFor(array $challenge): User
    {
        return User::findOrFail($challenge['user_id']);
    }

    public function assertPurpose(array $challenge, string $purpose): void
    {
        if (($challenge['purpose'] ?? null) !== $purpose) {
            throw ValidationException::withMessages([
                'challenge_token' => ['This verification request is no longer valid. Please sign in again.'],
            ]);
        }
    }

    public function verifyCode(string $token, array $challenge, string $channel, string $code): void
    {
        if (! in_array($channel, $challenge['channels'] ?? [], true)) {
            throw ValidationException::withMessages([
                'challenge_token' => ['This verification request does not expect a code for that channel.'],
            ]);
        }

        $key = $this->otpKey($token, $channel);
        $otp = Cache::get($key);

        if (! is_array($otp)) {
            throw ValidationException::withMessages([
                'code' => ['That code has expired. Request a new one.'],
            ]);
        }

        if ($otp['attempts'] >= config('verification.max_attempts')) {
            Cache::forget($key);
            throw ValidationException::withMessages([
                'code' => ['Too many incorrect attempts. Request a new code.'],
            ]);
        }

        if (! hash_equals($otp['hash'], $this->hash(trim($code)))) {
            $otp['attempts']++;
            Cache::put($key, $otp, now()->addMinutes((int) config('verification.expires_in')));

            throw ValidationException::withMessages([
                'code' => ['The verification code is incorrect.'],
            ]);
        }

        Cache::forget($key);
    }

    /**
     * Store and verify a phone number supplied at first login, then text a code to it.
     *
     * @return array<string, string>
     */
    public function attachPhone(string $token, array &$challenge, User $user, string $phone): array
    {
        $normalized = app(SmsService::class)->normalize($phone);
        $user->phone = $normalized;
        $user->save();

        $challenge['phone'] = $normalized;
        $challenge['phone_required'] = false;
        $this->putChallenge($token, $challenge);

        $code = $this->sendCode($token, $challenge, 'phone', $user, $normalized);

        return $code === null ? [] : ['phone' => $code];
    }

    /** @return array<string, string> */
    public function resend(string $token, array &$challenge, string $channel, User $user): array
    {
        if (! in_array($channel, $challenge['channels'] ?? [], true)) {
            throw ValidationException::withMessages([
                'channel' => ['That verification channel is not part of this request.'],
            ]);
        }

        $lastSentAt = $challenge['sent_at'][$channel] ?? null;
        if ($lastSentAt && now()->timestamp - (int) $lastSentAt < (int) config('verification.resend_seconds')) {
            throw ValidationException::withMessages([
                'channel' => ['Please wait a moment before requesting another code.'],
            ]);
        }

        $destination = $channel === 'phone' ? ($challenge['phone'] ?? $user->phone) : $user->email;
        $code = $this->sendCode($token, $challenge, $channel, $user, $destination);

        return $code === null ? [] : [$channel => $code];
    }

    public function markVerified(User $user, string $channel): void
    {
        if ($channel === 'email' && ! $user->email_verified_at) {
            $user->email_verified_at = now();
        }

        if ($channel === 'phone' && ! $user->phone_verified_at) {
            $user->phone_verified_at = now();
        }

        $user->save();
    }

    public function forget(string $token): void
    {
        Cache::forget($this->challengeKey($token));
        Cache::forget($this->otpKey($token, 'email'));
        Cache::forget($this->otpKey($token, 'phone'));
    }

    /**
     * Shape shared by all "check your codes" API responses.
     *
     * @param  array<string, mixed>  $challenge
     * @param  array<string, string>  $codes
     * @return array<string, mixed>
     */
    public function payload(string $token, array $challenge, User $user, array $codes = []): array
    {
        $phone = $challenge['phone'] ?? $user->phone;

        $payload = [
            'verification_required' => true,
            'flow' => $challenge['purpose'],
            'challenge_token' => $token,
            'channels' => array_values($challenge['channels']),
            'phone_required' => ! empty($challenge['phone_required']) && ! $user->phone,
            'destination' => [
                'email' => $this->maskEmail($user->email),
                'phone' => $phone ? $this->sms->mask($phone) : null,
            ],
            'expires_in' => (int) config('verification.expires_in') * 60,
        ];

        if ($codes !== []) {
            $payload['codes'] = $codes;
        }

        return $payload;
    }

    /** @param array<string, mixed> $challenge */
    private function sendCode(
        string $token,
        array &$challenge,
        string $channel,
        User $user,
        ?string $destination,
    ): ?string {
        $length = (int) config('verification.code_length');
        $code = str_pad((string) random_int(0, (10 ** $length) - 1), $length, '0', STR_PAD_LEFT);

        Cache::put(
            $this->otpKey($token, $channel),
            ['hash' => $this->hash($code), 'attempts' => 0],
            now()->addMinutes((int) config('verification.expires_in')),
        );

        if ($channel === 'email') {
            Mail::to($user->email)->send(new VerificationCodeMail($code, $this->purposeLabel($challenge['purpose'])));
        } elseif ($destination) {
            $minutes = config('verification.expires_in');
            $this->sms->send($destination, "CropDirect code: {$code}. Valid for {$minutes} minutes. Do not share it.");
        } else {
            return null;
        }

        $challenge['sent_at'][$channel] = now()->timestamp;
        $this->putChallenge($token, $challenge);

        Log::info("CropDirect verification code issued", [
            'user_id' => $user->id,
            'channel' => $channel,
            'purpose' => $challenge['purpose'],
        ]);

        return config('verification.expose_codes') ? $code : null;
    }

    /** @param array<string, mixed> $challenge */
    private function putChallenge(string $token, array $challenge): void
    {
        Cache::put(
            $this->challengeKey($token),
            $challenge,
            now()->addMinutes((int) config('verification.challenge_expires_in')),
        );
    }

    private function challengeKey(string $token): string
    {
        return "verification:challenge:{$token}";
    }

    private function otpKey(string $token, string $channel): string
    {
        return "verification:otp:{$token}:{$channel}";
    }

    private function hash(string $code): string
    {
        return hash_hmac('sha256', $code, (string) config('app.key'));
    }

    private function purposeLabel(string $purpose): string
    {
        return match ($purpose) {
            'register' => 'account registration',
            'otp_login' => 'code sign-in',
            default => 'sign-in approval',
        };
    }

    private function maskEmail(string $email): string
    {
        [$local, $domain] = array_pad(explode('@', $email, 2), 2, '');

        return substr($local, 0, 1).str_repeat('•', max(1, strlen($local) - 1)).'@'.$domain;
    }
}
