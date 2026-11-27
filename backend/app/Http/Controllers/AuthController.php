<?php

namespace App\Http\Controllers;

use App\Models\User;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;
use Laravel\Sanctum\PersonalAccessToken;

class AuthController extends Controller
{
    public function register(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'first_name' => 'required|string|max:100',
            'middle_name' => 'nullable|string|max:100',
            'last_name' => 'required|string|max:100',
            'email' => 'required|email|max:255|unique:users,email',
            'password' => 'required|string|min:6',
            'role' => 'required|in:manager,buyer',
            'verification' => 'nullable|string|max:50',
        ]);

        // Seller access is granted through the verification workflow after signup.
        $user = User::create([...$validated, 'role' => 'buyer', 'verification' => 'pending']);
        $token = $user->createToken('auth_token')->plainTextToken;

        return response()->json([
            'message' => 'User registered successfully',
            'user' => $user->accountDetails(),
            'token' => $token,
        ], 201);
    }

    public function login(Request $request): JsonResponse
    {
        $credentials = $request->validate([
            'email' => 'required|email',
            'password' => 'required|string',
        ]);

        if (!Auth::attempt($credentials)) {
            throw ValidationException::withMessages([
                'email' => ['The provided credentials do not match our records.'],
            ]);
        }

        // Establish the Sanctum SPA session (cookies) for the Next.js frontend.
        if ($request->hasSession()) {
            $request->session()->regenerate();
        }

        $user = $request->user();
        $token = $user->createToken('auth_token')->plainTextToken;

        return response()->json([
            'message' => 'Login successful',
            'user' => $user->accountDetails(),
            'token' => $token,
        ]);
    }

    public function logout(Request $request): JsonResponse
    {
        $token = $request->user()->currentAccessToken();
        if (!$token instanceof PersonalAccessToken && $request->bearerToken()) {
            $token = PersonalAccessToken::findToken($request->bearerToken());
        }
        if ($token instanceof PersonalAccessToken && $token->tokenable?->is($request->user())) {
            $token->delete();
        }

        if ($request->hasSession()) {
            Auth::guard('web')->logout();
            $request->session()->invalidate();
            $request->session()->regenerateToken();
        }

        return response()->json([
            'message' => 'Logged out successfully',
        ]);
    }

    public function me(Request $request): JsonResponse
    {
        return response()->json([
            ...$request->user()->accountDetails(),
            'documents' => $request->user()->documents()->get(),
        ]);
    }

    public function switchRole(Request $request): JsonResponse
    {
        $role = $request->validate(['role' => 'required|in:buyer,manager'])['role'];
        $user = DB::transaction(function () use ($request, $role) {
            $user = User::lockForUpdate()->findOrFail($request->user()->id);
            abort_unless(
                $user->role !== 'admin' && $user->sellerApproved()
                && empty(array_diff(['buyer', 'manager'], $user->assignedRoles())),
                403,
                'An approved dual-role account is required.',
            );
            $user->forceFill(['active_role' => $role])->save();

            return $user;
        });

        return response()->json($user->accountDetails());
    }
}
