<?php

namespace App\Services;

use Illuminate\Support\Facades\Http;
use Illuminate\Validation\ValidationException;

class SupabaseAuthService
{
    /**
     * Validate a Supabase Auth access token and return the profile behind it.
     *
     * The token is checked server-to-server against Supabase's /auth/v1/user
     * endpoint, so a forged or expired token can never create a local session.
     *
     * @return array{email: string, meta: array<string, mixed>, provider: string}
     */
    public function userFromToken(string $accessToken): array
    {
        $url = $this->baseUrl();
        $key = config('services.supabase.anon_key');

        if (! $url || ! $key) {
            throw ValidationException::withMessages([
                'access_token' => ['Social sign-in is not configured on this server.'],
            ]);
        }

        $response = Http::timeout(10)
            ->acceptJson()
            ->withHeaders(['apikey' => $key])
            ->withToken($accessToken)
            ->get("{$url}/auth/v1/user");

        if ($response->failed()) {
            throw ValidationException::withMessages([
                'access_token' => ['That social sign-in could not be verified. Please try again.'],
            ]);
        }

        $data = $response->json();
        $email = strtolower(trim((string) ($data['email'] ?? '')));

        if ($email === '' || filter_var($email, FILTER_VALIDATE_EMAIL) === false) {
            throw ValidationException::withMessages([
                'access_token' => ['The social account did not provide a usable email address.'],
            ]);
        }

        return [
            'email' => $email,
            'meta' => is_array($data['user_metadata'] ?? null) ? $data['user_metadata'] : [],
            'provider' => (string) ($data['app_metadata']['provider'] ?? 'social'),
        ];
    }

    /**
     * Supabase's project URL is sometimes copied from Settings → API as
     * "https://<ref>.supabase.co/rest/v1/". Keep only the origin so auth
     * URLs are built correctly in either case.
     */
    private function baseUrl(): ?string
    {
        $parts = parse_url(trim((string) config('services.supabase.url')));

        if (! $parts || ! in_array($parts['scheme'] ?? null, ['http', 'https'], true) || empty($parts['host'])) {
            return null;
        }

        $base = "{$parts['scheme']}://{$parts['host']}";

        return isset($parts['port']) ? "{$base}:{$parts['port']}" : $base;
    }
}