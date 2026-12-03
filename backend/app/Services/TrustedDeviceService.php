<?php

namespace App\Services;

use App\Models\TrustedDevice;
use App\Models\User;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Support\Str;
use Symfony\Component\HttpFoundation\Cookie;

class TrustedDeviceService
{
    public const COOKIE = 'cropdirect_trusted_device';

    /**
     * Preserves the original 30-day expiry when rotating an already-trusted device
     * during login so the trust window expires cleanly after 30 days instead of
     * sliding forever.
     */
    private ?Carbon $preservedExpiresAt = null;

    /**
     * @return array{plain: string, cookie: Cookie}
     */
    public function issue(Request $request, User $user): array
    {
        $plain = Str::random(64);
        $days = max(1, (int) config('verification.trusted_device_days', 30));

        if ($this->preservedExpiresAt !== null && $this->preservedExpiresAt->isFuture()) {
            $expiresAt = $this->preservedExpiresAt->copy();
            $minutes = max(1, (int) ceil(now()->diffInSeconds($expiresAt) / 60));
            $this->preservedExpiresAt = null;
        } else {
            $expiresAt = now()->addDays($days);
            $minutes = $days * 24 * 60;
        }

        TrustedDevice::query()
            ->where('user_id', $user->id)
            ->where('expires_at', '<=', now())
            ->delete();

        TrustedDevice::create([
            'user_id' => $user->id,
            'token_hash' => $this->hash($plain),
            'device_name' => Str::limit((string) $request->userAgent(), 255, ''),
            'ip_address' => $request->ip(),
            'last_used_at' => now(),
            'expires_at' => $expiresAt,
        ]);

        return ['plain' => $plain, 'cookie' => $this->cookie($plain, $minutes)];
    }

    public function resolve(Request $request, User $user): ?TrustedDevice
    {
        $plain = $this->plainFromRequest($request);
        if ($plain === null) {
            return null;
        }

        $device = TrustedDevice::query()
            ->where('user_id', $user->id)
            ->where('token_hash', $this->hash($plain))
            ->where('expires_at', '>', now())
            ->first();

        if ($device) {
            // Rotate the token on login for security, while preserving the fixed 30-day expiry.
            $this->preservedExpiresAt = $device->expires_at?->copy();
            $device->delete();
        }

        return $device;
    }

    public function forget(Request $request): void
    {
        $this->preservedExpiresAt = null;

        $plain = $this->plainFromRequest($request);
        if ($plain === null) {
            return;
        }

        TrustedDevice::query()
            ->where('token_hash', $this->hash($plain))
            ->delete();
    }

    public function forgetCookie(): Cookie
    {
        return cookie()->forget(self::COOKIE);
    }

    private function plainFromRequest(Request $request): ?string
    {
        $plain = $request->cookie(self::COOKIE);
        if (is_string($plain) && $plain !== '') {
            return $plain;
        }

        $plain = $request->input('device_token');
        if (is_string($plain) && $plain !== '') {
            return $plain;
        }

        return null;
    }

    private function hash(string $plain): string
    {
        return hash_hmac('sha256', $plain, (string) config('app.key'));
    }

    private function cookie(string $plain, int $minutes): Cookie
    {
        return cookie(
            self::COOKIE,
            $plain,
            $minutes,
            '/',
            config('session.domain'),
            (bool) config('session.secure'),
            true,
            false,
            config('session.same_site', 'lax'),
        );
    }
}

