<?php

namespace App\Services;

use App\Mail\VerificationCodeMail;
use App\Models\User;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

class VerificationService
{
    public function __construct(private SmsService $sms) {}

    /**
     * Start a verification challenge. When $sendImmediately is false (used for
     * multi-step registration before Step 6), no code is sent until the user
     * chooses Email or Mobile on Step 6.
     *
     * @param  array<int, string>  $channels
     * @return array{token: string, challenge: array<string, mixed>, codes: array<string, string>}
     */
    public function createChallenge(
        User $user,
        array $channels,
        string $purpose,
        bool $sendImmediately = true,
    ): array {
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
        if ($sendImmediately) {
            foreach ($channels as $channel) {
                if ($channel === 'phone' && ! $user->phone) {
                    continue;
                }

                $code = $this->sendCode($token, $challenge, $channel, $user, $user->phone);
                if ($code !== null) {
                    $codes[$channel] = $code;
                }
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
                'code' => ['This code has expired. Request a new one.'],
            ]);
        }

        $user = $this->userFor($challenge);
        $destination = $channel === 'email' ? $user->email : $user->phone;
        if (isset($otp['destination_hash']) && ! hash_equals($otp['destination_hash'], $this->hash((string) $destination))) {
            Cache::forget($key);
            throw ValidationException::withMessages(['code' => ['The destination changed. Request a new code.']]);
        }

        $expiresAt = isset($otp['expires_at'])
            ? Carbon::createFromTimestamp((int) $otp['expires_at'])
            : now()->addMinutes($this->expiresInMinutes());

        if ($expiresAt->isPast()) {
            Cache::forget($key);
            throw ValidationException::withMessages([
                'code' => ['This code has expired. Request a new one.'],
            ]);
        }

        $maxAttempts = max(1, (int) config('verification.max_attempts', 5));

        if (($otp['attempts'] ?? 0) >= $maxAttempts) {
            Cache::forget($key);
            throw ValidationException::withMessages([
                'code' => ['Too many wrong tries. Request a new code.'],
            ]);
        }

        if (! hash_equals($otp['hash'], $this->hash(trim($code)))) {
            $otp['attempts'] = ((int) ($otp['attempts'] ?? 0)) + 1;

            if ($otp['attempts'] >= $maxAttempts) {
                Cache::forget($key);
                throw ValidationException::withMessages([
                    'code' => ['Too many wrong tries. Request a new code.'],
                ]);
            }

            // Keep original expiry timestamp instead of extending it on wrong tries.
            Cache::put($key, $otp, $expiresAt);

            throw ValidationException::withMessages([
                'code' => ['That code is not correct. Please try again.'],
            ]);
        }

        Cache::forget($key);
    }

    /**
     * Send a verification code on the user's chosen channel (email or phone)
     * during Step 6, respecting the 60-second resend wait if already sent.
     *
     * @return array<string, string>
     */
    public function sendForChannel(string $token, array &$challenge, string $channel, User $user): array
    {
        if (! in_array($channel, $challenge['channels'] ?? [], true)) {
            throw ValidationException::withMessages([
                'channel' => ['That verification channel is not available for this request.'],
            ]);
        }

        $lastSentAt = $challenge['sent_at'][$channel] ?? null;
        $resendWait = $this->resendSeconds();
        if ($lastSentAt && now()->timestamp - (int) $lastSentAt < $resendWait) {
            $remaining = $resendWait - (now()->timestamp - (int) $lastSentAt);
            throw ValidationException::withMessages([
                'channel' => ["Please wait {$remaining} seconds before requesting another code."],
            ]);
        }

        $destination = $channel === 'phone' ? ($challenge['phone'] ?? $user->phone) : $user->email;
        if (! $destination) {
            throw ValidationException::withMessages([
                'channel' => [$channel === 'phone'
                    ? 'Add a valid mobile number first to verify by SMS.'
                    : 'Add a valid email address first to verify by email.'],
            ]);
        }

        $code = $this->sendCode($token, $challenge, $channel, $user, $destination);

        return $code === null ? [] : [$channel => $code];
    }

    /**
     * Store a phone number supplied mid-flow and text a code to it.
     *
     * @return array<string, string>
     */
    public function attachPhone(string $token, array &$challenge, User $user, string $phone): array
    {
        $normalized = $this->sms->normalize($phone);
        $user->phone = $normalized;
        $user->save();

        $challenge['phone'] = $normalized;
        $challenge['phone_required'] = false;
        $this->putChallenge($token, $challenge);

        $code = $this->sendCode($token, $challenge, 'phone', $user, $normalized);

        return $code === null ? [] : ['phone' => $code];
    }

    /**
     * Update a mistyped email or mobile number during Step 6 ("Change email / number")
     * and immediately issue a fresh verification code to the corrected destination.
     *
     * @return array<string, string>
     */
    public function updateContactAndSend(
        string $token,
        array &$challenge,
        User $user,
        string $channel,
        string $value,
    ): array {
        if ($channel === 'email') {
            $user->email = $value;
            $user->email_verified_at = null;
            $user->save();
            $destination = $user->email;
        } else {
            $normalized = $this->sms->normalize($value);
            $user->phone = $normalized;
            $user->phone_verified_at = null;
            $user->save();
            $challenge['phone'] = $normalized;
            $challenge['phone_required'] = false;
            $destination = $normalized;
        }

        // Clear any previous code and cooldown on the changed channel.
        Cache::forget($this->otpKey($token, $channel));
        unset($challenge['sent_at'][$channel]);
        $this->putChallenge($token, $challenge);

        $code = $this->sendCode($token, $challenge, $channel, $user, $destination);

        return $code === null ? [] : [$channel => $code];
    }

    /** @return array<string, string> */
    public function resend(string $token, array &$challenge, string $channel, User $user): array
    {
        return $this->sendForChannel($token, $challenge, $channel, $user);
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
     * Shape shared by all verification challenge API responses.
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
            'expires_in' => $this->expiresInMinutes() * 60,
            'resend_wait_seconds' => $this->resendSeconds(),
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
        $length = max(4, (int) config('verification.code_length', 6));
        $code = str_pad((string) random_int(0, (10 ** $length) - 1), $length, '0', STR_PAD_LEFT);
        $expiresAt = now()->addMinutes($this->expiresInMinutes());

        Cache::put(
            $this->otpKey($token, $channel),
            [
                'hash' => $this->hash($code),
                'destination_hash' => $this->hash((string) ($channel === 'email' ? $user->email : $destination)),
                'attempts' => 0,
                'expires_at' => $expiresAt->timestamp,
            ],
            $expiresAt,
        );

        if ($channel === 'email') {
            Mail::to($user->email)->send(new VerificationCodeMail($code, $this->purposeLabel($challenge['purpose'])));
        } elseif ($destination) {
            $minutes = $this->expiresInMinutes();
            $this->sms->send($destination, "CropDirect code: {$code}. Valid for {$minutes} minutes. Do not share it.");
        } else {
            return null;
        }

        $challenge['sent_at'][$channel] = now()->timestamp;
        $this->putChallenge($token, $challenge);

        Log::info('CropDirect verification code issued', [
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
            now()->addMinutes(max(15, (int) config('verification.challenge_expires_in', 30))),
        );
    }

    private function expiresInMinutes(): int
    {
        return max(1, (int) config('verification.expires_in', 10));
    }

    private function resendSeconds(): int
    {
        return max(0, (int) config('verification.resend_seconds', 60));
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
