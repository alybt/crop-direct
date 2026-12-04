<?php

namespace App\Http\Controllers;

use App\Http\Controllers\Concerns\IssuesAuthTokens;
use App\Models\Branch;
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

    private const PH_MOBILE_REGEX = '/^(?:\+63|0)9\d{9}$/';

    public function __construct(
        private VerificationService $verification,
        private TrustedDeviceService $trustedDevices,
    ) {}

    /**
     * Step 1 (Manager path): validate an invitation code before Step 2.
     */
    public function verifyInvitationCode(Request $request): JsonResponse
    {
        $data = $request->validate([
            'invitation_code' => ['required', 'string', 'max:32'],
        ]);

        $branch = $this->resolveValidInvitation($data['invitation_code']);

        return response()->json([
            'valid' => true,
            'branch' => [
                'id' => $branch->id,
                'name' => $branch->name,
                'address' => $branch->address,
                'business_name' => $branch->owner?->company_name ?: $branch->owner?->full_name,
            ],
        ]);
    }

    /**
     * Steps 1–4: create the draft account (verification = 'unverified') so the
     * user can upload ID/business documents in Step 5 and verify via Email or
     * Mobile in Step 6.
     */
    public function register(Request $request): JsonResponse
    {
        $role = (string) $request->input('role', '');
        $cleanedPhone = $this->sanitizePhone((string) $request->input('phone', ''));
        $request->merge(['phone' => $cleanedPhone]);

        $rules = array_merge([
            'role' => ['required', 'in:buyer,farmer,business_owner,manager'],
            'invitation_code' => [$role === 'manager' ? 'required' : 'nullable', 'string', 'max:32'],
            'first_name' => ['required', 'string', 'max:100'],
            'middle_name' => ['nullable', 'string', 'max:100'],
            'last_name' => ['required', 'string', 'max:100'],
            'birthdate' => ['required', 'date', 'before_or_equal:'.now()->subYears(18)->toDateString()],
            'email' => ['required', 'email', 'max:255', 'unique:users,email'],
            'phone' => ['required', 'string', 'regex:'.self::PH_MOBILE_REGEX],
            'password' => ['required', 'string', 'min:8', 'confirmed'],
            'verify_channel' => ['nullable', 'in:email,phone'],
        ], BusinessProfile::rulesForRole($role), PersonalAddress::rules());

        $validated = $request->validate($rules, $this->validationMessages());

        $sms = app(SmsService::class);
        $this->assertPhoneUnique($cleanedPhone);

        $branch = null;
        if ($validated['role'] === 'manager') {
            $branch = $this->resolveValidInvitation((string) $validated['invitation_code']);
        }

        $validated['phone'] = $sms->normalize($cleanedPhone);
        $validated['verification'] = 'unverified';
        $validated['invited_branch_id'] = $branch?->id;

        if ($validated['role'] === 'business_owner' && empty($validated['tin_dti_number'])) {
            $validated['tin_dti_number'] = $validated['registration_number'] ?? null;
        }

        unset($validated['invitation_code'], $validated['verify_channel']);

        $profile = array_intersect_key($validated, BusinessProfile::rules());
        foreach ([
            'company_name',
            'business_type',
            'tin_dti_number',
            'street',
            'barangay',
            'city_municipality',
            'province',
            'region',
            'postal_code',
        ] as $field) {
            unset($validated[$field]);
        }
        $user = User::create($validated);
        app(BusinessProfileService::class)->syncUserCompany($user, $profile);
        $user->load('company');

        // Create a Step 6 verification challenge. Do not spam Email/SMS yet unless a channel was requested.
        $sendImmediately = $request->filled('verify_channel');
        $channels = ['email', 'phone'];
        $result = $this->verification->createChallenge($user, $channels, 'register', false);
        $codes = [];

        if ($sendImmediately) {
            $codes = $this->verification->sendForChannel(
                $result['token'],
                $result['challenge'],
                (string) $request->input('verify_channel'),
                $user,
            );
        }

        // Issue a short-scoped onboarding token so Step 5 document uploads are authenticated to this user.
        $onboardingToken = $user->createToken('onboarding', ['onboarding'])->plainTextToken;

        return response()->json(array_merge(
            [
                'message' => 'Account details saved. Upload your documents to continue.',
                'next_step' => 'documents',
                'skip_verification' => false,
                'token' => $onboardingToken,
                'user' => $user->accountDetails(),
            ],
            $this->verification->payload($result['token'], $result['challenge'], $user, $codes),
        ), 201);
    }

    /**
     * Google sign-up path: completes Step 1 (role / invite code), Step 3 (Personal),
     * and Step 4 (Details) for a new Google user before Step 5 (Documents).
     * Step 6 is skipped because Google already confirmed the user's email.
     */
    public function completeSocialProfile(Request $request): JsonResponse
    {
        /** @var User $user */
        $user = $request->user();
        abort_unless($user->isUnverified() && ! $user->birthdate && $user->email_verified_at !== null, 403);
        $role = (string) $request->input('role', $user->role);
        $cleanedPhone = $this->sanitizePhone((string) $request->input('phone', ''));
        $request->merge(['phone' => $cleanedPhone]);

        $rules = array_merge([
            'role' => ['required', 'in:buyer,farmer,business_owner,manager'],
            'invitation_code' => [$role === 'manager' ? 'required' : 'nullable', 'string', 'max:32'],
            'first_name' => ['required', 'string', 'max:100'],
            'middle_name' => ['nullable', 'string', 'max:100'],
            'last_name' => ['required', 'string', 'max:100'],
            'birthdate' => ['required', 'date', 'before_or_equal:'.now()->subYears(18)->toDateString()],
            'phone' => ['required', 'string', 'regex:'.self::PH_MOBILE_REGEX],
        ], BusinessProfile::rulesForRole($role));

        $validated = $request->validate($rules, $this->validationMessages());
        $this->assertPhoneUnique($cleanedPhone, $user->id);

        $branch = null;
        if ($validated['role'] === 'manager') {
            $branch = $this->resolveValidInvitation((string) $validated['invitation_code']);
        }

        $validated['phone'] = app(SmsService::class)->normalize($cleanedPhone);
        $validated['invited_branch_id'] = $branch?->id;

        if ($validated['role'] === 'business_owner' && empty($validated['tin_dti_number'])) {
            $validated['tin_dti_number'] = $validated['registration_number'] ?? null;
        }

        unset($validated['invitation_code']);

        $user->fill($validated);
        $user->save();

        return response()->json([
            'message' => 'Profile saved. Upload your valid ID and required documents to finish.',
            'next_step' => 'documents',
            'skip_verification' => $user->email_verified_at !== null,
            'user' => $user->fresh()->accountDetails(),
        ]);
    }

    /**
     * Step 5 (Section 5.5): Business Owner presses "I don't have these papers yet".
     * Moves the account to the solo Farmer / Seller path (1 valid ID only).
     */
    public function downgradeToFarmer(Request $request): JsonResponse
    {
        /** @var User $user */
        $user = $request->user();

        abort_unless($user->isUnverified(), 403);
        if ($user->role !== 'business_owner') {
            return response()->json([
                'message' => 'This account is already outside the Business Owner path.',
                'user' => $user->accountDetails(),
            ]);
        }

        $user->role = 'farmer';
        if (! $user->farm_name && $user->company_name) {
            $user->farm_name = $user->company_name;
        }
        $user->company_name = null;
        $user->business_type = null;
        $user->registration_number = null;
        $user->tin = null;
        $user->tin_dti_number = null;
        $user->save();

        return response()->json([
            'message' => 'You can start as a Farmer / Seller with your valid ID and add your business papers later.',
            'user' => $user->fresh()->accountDetails(),
        ]);
    }

    /**
     * Finalize sign-up (or re-submit after rejection) once documents are uploaded
     * and either email or mobile has been verified. Moves account to Pending approval.
     */
    public function submitRegistration(Request $request): JsonResponse
    {
        /** @var User $user */
        $user = $request->user();

        if (! $user->birthdate || ! $user->phone || ! $user->hasRegistrationDocuments()) {
            throw ValidationException::withMessages([
                'documents' => ['Upload a valid ID or backup proof and any required business papers before submitting.'],
            ]);
        }

        if (! $user->hasVerifiedContact()) {
            throw ValidationException::withMessages([
                'verification' => ['Verify your email address or mobile number before submitting your account.'],
            ]);
        }

        abort_unless(in_array($user->verification, ['unverified', 'rejected', 'pending'], true), 409);

        if (in_array($user->verification, ['unverified', 'rejected'], true)) {
            $user->verification = 'pending';
            $user->verification_reason = null;
            $user->save();
        }

        return $this->authenticatedResponse(
            $request,
            $user->fresh(),
            'Your documents are being checked. We will notify you when your account is approved.',
        );
    }

    public function login(Request $request): JsonResponse
    {
        $credentials = $request->validate([
            'email' => ['required', 'email'],
            'password' => ['required', 'string'],
        ]);

        // Validate credentials only — no session is established until trust or OTP succeeds.
        if (! Auth::guard('web')->validate($credentials)) {
            throw ValidationException::withMessages([
                'email' => ['The provided credentials do not match our records.'],
            ]);
        }

        /** @var User $user */
        $user = User::where('email', $credentials['email'])->firstOrFail();

        // Unfinished draft accounts resume onboarding at Step 5 or Step 6.
        if ($user->isUnverified()) {
            $onboardingToken = $user->createToken('onboarding', ['onboarding'])->plainTextToken;
            $channels = array_values(array_filter(['email', $user->phone ? 'phone' : null]));
            $result = $this->verification->createChallenge($user, $channels, 'register', false);

            return response()->json(array_merge(
                [
                    'message' => 'Finish uploading your documents and verifying your account to continue.',
                    'onboarding_required' => true,
                    'next_step' => $user->hasRegistrationDocuments() ? 'verify' : 'documents',
                    'skip_verification' => $user->hasVerifiedContact(),
                    'token' => $onboardingToken,
                    'user' => $user->accountDetails(),
                ],
                $this->verification->payload($result['token'], $result['challenge'], $user),
            ));
        }

        // Trusted device stays valid for 30 fixed days, even across manual logouts.
        if ($this->trustedDevices->resolve($request, $user)) {
            return $this->authenticatedResponse($request, $user, 'Logged in successfully');
        }

        $result = $this->verification->createChallenge($user, ['email', 'phone'], 'login_2fa', true);

        return response()->json(array_merge(
            ['message' => 'Enter the code sent to your email or mobile number to finish signing in.'],
            $this->verification->payload($result['token'], $result['challenge'], $user, $result['codes']),
        ));
    }

    /**
     * Sign in / sign up with Google via Supabase Auth.
     * - Existing completed accounts sign in directly (Google already confirmed email).
     * - New Google accounts start as draft ('unverified') with email_verified_at set,
     *   route to Steps 3–5, and skip Step 6 (OTP verification).
     */
    public function socialLogin(Request $request, SupabaseAuthService $supabase): JsonResponse
    {
        $data = $request->validate([
            'access_token' => ['required', 'string'],
            'role' => ['nullable', 'in:buyer,farmer,business_owner,manager'],
        ]);

        $profile = $supabase->userFromToken($data['access_token']);
        $provider = ucfirst($profile['provider']);

        /** @var User|null $user */
        $user = User::where('email', $profile['email'])->first();

        if (! $user) {
            $user = User::create(array_merge(
                $this->namesFromProfile($profile['meta']),
                [
                    'email' => $profile['email'],
                    'password' => Str::random(40),
                    'role' => ($data['role'] ?? 'buyer') === 'manager' ? 'buyer' : ($data['role'] ?? 'buyer'),
                    'verification' => 'unverified',
                    'email_verified_at' => now(),
                ],
            ));

            $onboardingToken = $user->createToken('onboarding', ['onboarding'])->plainTextToken;

            return response()->json([
                'message' => "Signed in with {$provider}. Complete your personal details and documents to finish.",
                'onboarding_required' => true,
                'next_step' => 'personal',
                'skip_verification' => true,
                'token' => $onboardingToken,
                'user' => $user->accountDetails(),
            ], 201);
        }

        if (! $user->email_verified_at) {
            $user->email_verified_at = now();
            $user->save();
        }

        if ($user->isUnverified()) {
            $onboardingToken = $user->createToken('onboarding', ['onboarding'])->plainTextToken;
            $nextStep = (! $user->birthdate || ! $user->phone) ? 'personal' : 'documents';

            return response()->json([
                'message' => "Welcome back via {$provider}. Finish your account details and documents to submit.",
                'onboarding_required' => true,
                'next_step' => $nextStep,
                'skip_verification' => true,
                'token' => $onboardingToken,
                'user' => $user->accountDetails(),
            ]);
        }

        return $this->authenticatedResponse($request, $user, "Signed in with {$provider}");
    }

    public function logout(Request $request): JsonResponse
    {
        $token = $request->user()->currentAccessToken();
        if (! $token instanceof PersonalAccessToken && $request->bearerToken()) {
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

        $response = response()->json([
            'message' => 'Logged out successfully',
        ]);

        // Keep the 30-day trusted device intact across normal logouts.
        // Only clear it when the user explicitly requests to untrust this device.
        if ($request->boolean('forget_device')) {
            $this->trustedDevices->forget($request);
            $response->withCookie($this->trustedDevices->forgetCookie());
        }

        return $response;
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
    private function resolveValidInvitation(string $code): Branch
    {
        $normalizedCode = strtoupper(trim($code));

        $branch = Branch::with('owner')
            ->where('invitation_code', $normalizedCode)
            ->first();

        $invalidMessage = 'This invitation code is not valid. Ask your business owner for a new one.';

        if (! $branch) {
            throw ValidationException::withMessages(['invitation_code' => [$invalidMessage]]);
        }

        if ($branch->manager_id !== null) {
            throw ValidationException::withMessages(['invitation_code' => [$invalidMessage]]);
        }

        if ($branch->invitation_expires_at && now()->greaterThan($branch->invitation_expires_at)) {
            throw ValidationException::withMessages(['invitation_code' => [$invalidMessage]]);
        }

        if (! $branch->owner || ! \App\Support\BranchAccess::canOperate($branch->owner, $branch)
            || ($branch->status ?? 'active') !== 'active') {
            throw ValidationException::withMessages(['invitation_code' => [$invalidMessage]]);
        }

        return $branch;
    }

    private function sanitizePhone(string $phone): string
    {
        return preg_replace('/[\s\-()]+/', '', trim($phone)) ?? '';
    }

    private function assertPhoneUnique(string $cleanedPhone, ?int $ignoreUserId = null): void
    {
        $candidates = app(SmsService::class)->candidates($cleanedPhone);

        $exists = User::query()
            ->whereIn('phone', $candidates)
            ->when($ignoreUserId !== null, fn ($query) => $query->where('id', '!=', $ignoreUserId))
            ->exists();

        if ($exists) {
            throw ValidationException::withMessages([
                'phone' => ['That mobile number is already linked to another CropDirect account.'],
            ]);
        }
    }

    /** @return array<string, string> */
    private function validationMessages(): array
    {
        return [
            'password.min' => 'Password must be at least 8 characters.',
            'password.confirmed' => 'Passwords do not match.',
            'birthdate.before_or_equal' => 'You must be 18 or older to create an account.',
            'phone.regex' => 'Enter a Philippine mobile number, for example 0917 123 4567.',
        ];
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
}
