<?php

namespace App\Http\Controllers;

use App\Http\Controllers\Concerns\IssuesAuthTokens;
use App\Models\User;
use App\Services\SmsService;
use App\Services\SupabaseAuthService;
use App\Services\TrustedDeviceService;
use App\Services\VerificationService;
use App\Services\BusinessProfileService;
use App\Support\BusinessProfile;
use App\Support\PersonalAddress;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use Laravel\Sanctum\PersonalAccessToken;

class AuthController extends Controller
{
    use IssuesAuthTokens;

    public function __construct(
        private VerificationService $verification,
        private TrustedDeviceService $trustedDevices,
    ) {}

    public function register(Request $request): JsonResponse
    {
        $presence = BusinessProfile::requiredFor($request->input('role')) ? 'required' : 'nullable';

        $validated = $request->validate(array_merge([
            'first_name' => 'required|string|max:100',
            'middle_name' => 'nullable|string|max:100',
            'last_name' => 'required|string|max:100',
            'birthdate' => 'required|date|before:today',
            'email' => 'required|email|max:255|unique:users,email',
            'phone' => ['required', 'regex:/^(?:\+?63|0)?9\d{9}$/', 'unique:users,phone'],
            'password' => 'required|string|min:6',
            'role' => 'required|in:manager,buyer,business_owner',
            'verification' => 'nullable|string|max:50',
        ], BusinessProfile::rules($presence), PersonalAddress::rules()));

        $validated['phone'] = app(SmsService::class)->normalize($validated['phone']);
        $validated['role'] = $validated['role'] === 'manager' ? 'buyer' : $validated['role'];
        $validated['verification'] = 'pending';
        $profile = array_intersect_key($validated, BusinessProfile::rules());
        foreach (array_keys(BusinessProfile::FIELDS) as $field) {
            unset($validated[$field]);
        }
        $user = User::create($validated);
        app(BusinessProfileService::class)->syncUserCompany($user, $profile);
        $user->load('company');

        // Codes are sent immediately; the token is issued only after both are verified.
        $result = $this->verification->createChallenge($user, ['email', 'phone'], 'register');

        return response()->json(array_merge(
            ['message' => 'Account created. Verify your email and mobile number to continue.', 'user' => $user->accountDetails()],
            $this->verification->payload($result['token'], $result['challenge'], $user, $result['codes']),
        ), 201);
    }

    public function login(Request $request): JsonResponse
    {
        $credentials = $request->validate([
            'email' => 'required|email',
            'password' => 'required|string',
        ]);

        // Validate only — no session is established until the codes are verified.
        if (! Auth::validate($credentials)) {
            throw ValidationException::withMessages([
                'email' => ['The provided credentials do not match our records.'],
            ]);
        }

        /** @var User $user */
        $user = User::where('email', $credentials['email'])->firstOrFail();

        if ($this->trustedDevices->resolve($request, $user)) {
            return $this->authenticatedResponse($request, $user, 'Logged in successfully');
        }

        $result = $this->verification->createChallenge($user, ['email', 'phone'], 'login_2fa');

        return response()->json(array_merge(
            ['message' => 'Enter the code sent to your email or mobile number to finish signing in.'],
            $this->verification->payload($result['token'], $result['challenge'], $user, $result['codes']),
        ));
    }

    /**
     * Sign in / sign up with a social provider (Google, etc.) via Supabase Auth.
     *
     * The frontend completes the OAuth redirect with Supabase and sends us the
     * resulting access token. We verify it with Supabase, match or create the
     * local account by email, and issue our own Sanctum token. Accounts without
     * a mobile number finish the usual phone + SMS verification step first.
     */
    public function socialLogin(Request $request, SupabaseAuthService $supabase): JsonResponse
    {
        $data = $request->validate([
            'access_token' => ['required', 'string'],
            'role' => ['nullable', 'in:manager,buyer,business_owner'],
        ]);

        $profile = $supabase->userFromToken($data['access_token']);

        /** @var User|null $user */
        $user = User::where('email', $profile['email'])->first();

        if (! $user) {
            $user = User::create(array_merge(
                $this->namesFromProfile($profile['meta']),
                [
                    'email' => $profile['email'],
                    // Social accounts sign in with their provider or an email
                    // code; this random password is never shown to anyone.
                    'password' => Str::random(40),
                    'role' => ($data['role'] ?? null) === 'business_owner' ? 'business_owner' : 'buyer',
                    'verification' => 'pending',
                    'email_verified_at' => now(),
                ],
            ));
        } elseif (! $user->email_verified_at) {
            // The provider has already proven ownership of this email.
            $user->email_verified_at = now();
            $user->save();
        }

        $provider = ucfirst($profile['provider']);

        if ($user->phone) {
            return $this->authenticatedResponse($request, $user, "Signed in with {$provider}");
        }

        $result = $this->verification->createChallenge($user, ['phone'], 'social_login');

        return response()->json(array_merge(
            ['message' => "Signed in with {$provider}. Add your mobile number to finish setting up your account."],
            $this->verification->payload($result['token'], $result['challenge'], $user, $result['codes']),
        ));
    }

    /**
     * Split the provider's profile name into first/last name columns.
     *
     * @param  array<string, mixed>  $meta
     * @return array{first_name: string, last_name: string}
     */
    private function namesFromProfile(array $meta): array
    {
        $first = trim((string) ($meta['given_name'] ?? ''));
        $last = trim((string) ($meta['family_name'] ?? ''));

        if ($first === '' && $last === '') {
            $full = trim((string) ($meta['full_name'] ?? $meta['name'] ?? ''));
            $parts = preg_split('/\s+/', $full, 2) ?: [];
            $first = $parts[0] ?? '';
            $last = $parts[1] ?? '';
        }

        return [
            'first_name' => Str::limit($first !== '' ? $first : 'CropDirect', 100, ''),
            'last_name' => Str::limit($last !== '' ? $last : 'User', 100, ''),
        ];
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

        $this->trustedDevices->forget($request);

        if ($request->hasSession()) {
            Auth::guard('web')->logout();
            $request->session()->invalidate();
            $request->session()->regenerateToken();
        }

        return response()->json([
            'message' => 'Logged out successfully',
        ])->withCookie($this->trustedDevices->forgetCookie());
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
                in_array($user->role, ['buyer', 'manager'], true) && $user->sellerApproved()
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
