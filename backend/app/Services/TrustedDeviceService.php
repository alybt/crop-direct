<?php

namespace App\Services;

use App\Models\TrustedDevice;
use App\Models\User;
use Illuminate\Http\Request;
use Illuminate\Support\Str;
use Symfony\Component\HttpFoundation\Cookie;

class TrustedDeviceService
{
    public const COOKIE = 'cropdirect_trusted_device';

    /**
     * @return array{plain: string, cookie: Cookie}
     */
    public function issue(Request $request, User $user): array
    {
        $plain = Str::random(64);
        $days = max(1, (int) config('verification.trusted_device_days', 30));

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
            'expires_at' => now()->addDays($days),
        ]);

        return ['plain' => $plain, 'cookie' => $this->cookie($plain, $days)];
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
            // Rotate on use: remove the old record; authenticatedResponse issues a fresh one.
            $device->delete();
        }

        return $device;
    }

    public function forget(Request $request): void
    {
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

    private function cookie(string $plain, int $days): Cookie
    {
        return cookie(
            self::COOKIE,
            $plain,
            $days * 24 * 60,
            '/',
            config('session.domain'),
            (bool) config('session.secure'),
            true,
            false,
            config('session.same_site', 'lax'),
        );
    }
}
