<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;
use Laravel\Sanctum\PersonalAccessToken;
use Symfony\Component\HttpFoundation\Response;

class RestrictSignupSession
{
    public function handle(Request $request, Closure $next): Response
    {
        if ($request->routeIs('documents.show', 'documents.destroy')
            || $request->is('api/verification/*', 'api/otp/*', 'api/login', 'api/register', 'api/auth/social',
                'api/invitations/verify', 'api/password/*')) {
            return $next($request);
        }

        $user = $request->user('sanctum');
        $token = $user?->currentAccessToken();

        if ($user?->isUnverified()
            || ($token instanceof PersonalAccessToken && $token->abilities === ['onboarding'])) {
            abort_unless(in_array($request->path(), [
                'api/user',
                'api/logout',
                'api/register/complete-profile',
                'api/register/downgrade-to-farmer',
                'api/register/submit',
                'api/documents',
            ], true), 403, 'Complete registration to access this resource.');
        }

        return $next($request);
    }
}
