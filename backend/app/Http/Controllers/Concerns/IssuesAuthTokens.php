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
        Auth::login($user);

        if ($request->hasSession()) {
            $request->session()->regenerate();
        }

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
