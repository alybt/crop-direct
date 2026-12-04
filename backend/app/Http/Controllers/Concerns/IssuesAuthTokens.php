<?php

namespace App\Http\Controllers\Concerns;

use App\Models\User;
use App\Services\TrustedDeviceService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;

trait IssuesAuthTokens
{
    protected function authenticatedResponse(Request $request, User $user, string $message): JsonResponse
    {
        // Refresh the web guard too: Sanctum reuses it for session-authenticated
        // requests, and the pre-verification user object would otherwise be stale.
        if ($request->hasSession()) {
            Auth::guard('web')->login($user);
            $request->session()->regenerate();
        }

        $user->tokens()->where('name', 'onboarding')->delete();
        $trusted = app(TrustedDeviceService::class)->issue($request, $user);

        $response = response()->json([
            'message' => $message,
            'user' => [...$user->accountDetails(), 'documents' => $user->documents()->get()],
            'token' => $user->createToken('auth_token')->plainTextToken,
            'device_token' => $trusted['plain'],
        ]);

        return $response->withCookie($trusted['cookie']);
    }
}
