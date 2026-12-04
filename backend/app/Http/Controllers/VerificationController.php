<?php

namespace App\Http\Controllers;

use App\Http\Controllers\Concerns\IssuesAuthTokens;
use App\Models\User;
use App\Services\SmsService;
use App\Services\VerificationService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

class VerificationController extends Controller
{
    use IssuesAuthTokens;

    private const PH_MOBILE_REGEX = '/^(?:\+63|0)9\d{9}$/';

    public function __construct(private VerificationService $verification) {}

    /**
     * Passwordless sign-in: send a single code to the email or mobile supplied.
     */
    public function requestOtpLogin(Request $request): JsonResponse
    {
        $data = $request->validate([
            'identifier' => ['required', 'string', 'max:255'],
        ]);

        $identifier = trim($data['identifier']);
        $isEmail = filter_var($identifier, FILTER_VALIDATE_EMAIL) !== false;

        if ($isEmail) {
            $user = User::where('email', $identifier)->first();
        } else {
            $cleaned = preg_replace('/[\s\-()]+/', '', $identifier) ?? '';
            $user = User::whereIn('phone', app(SmsService::class)->candidates($cleaned))->first();
        }

        if (! $user) {
            throw ValidationException::withMessages([
                'identifier' => ['No CropDirect account matches that email address or mobile number.'],
            ]);
        }

        $channel = $isEmail ? 'email' : 'phone';
        $result = $this->verification->createChallenge($user, [$channel], 'otp_login');

        return response()->json(array_merge(
            ['message' => $channel === 'email'
                ? 'A sign-in code was sent to your email address.'
                : 'A sign-in code was sent to your mobile number.'],
            $this->verification->payload($result['token'], $result['challenge'], $user, $result['codes']),
        ));
    }

    public function verifyOtpLogin(Request $request): JsonResponse
    {
        $data = $request->validate([
            'challenge_token' => ['required', 'string'],
            'code' => ['required', 'string'],
        ]);

        $challenge = $this->verification->getChallenge($data['challenge_token']);
        if (! $challenge) {
            throw ValidationException::withMessages([
                'challenge_token' => ['This code has expired. Request a new one.'],
            ]);
        }

        $this->verification->assertPurpose($challenge, 'otp_login');
        $user = $this->verification->userFor($challenge);
        $channel = $challenge['channels'][0];

        $this->verification->verifyCode($data['challenge_token'], $challenge, $channel, $data['code']);
        $this->verification->markVerified($user, $channel);
        $this->verification->forget($data['challenge_token']);

        if ($user->isUnverified()) {
            return response()->json([
                'message' => 'Finish your registration to continue.',
                'onboarding_required' => true,
                'next_step' => $user->birthdate ? 'documents' : 'personal',
                'skip_verification' => true,
                'token' => $user->createToken('onboarding', ['onboarding'])->plainTextToken,
                'user' => $user->accountDetails(),
            ]);
        }

        return $this->authenticatedResponse($request, $user, 'Signed in with your verification code');
    }

    /**
     * Step 6 (Sign-Up): user chooses Email or Mobile and requests a code.
     */
    public function sendForRegistration(Request $request): JsonResponse
    {
        $data = $request->validate([
            'challenge_token' => ['required', 'string'],
            'channel' => ['required', 'in:email,phone'],
        ]);

        $token = $data['challenge_token'];
        $challenge = $this->verification->getChallenge($token);
        if (! $challenge) {
            throw ValidationException::withMessages([
                'challenge_token' => ['This verification session has expired. Please sign in to continue.'],
            ]);
        }

        $user = $this->verification->userFor($challenge);
        $codes = $this->verification->sendForChannel($token, $challenge, $data['channel'], $user);

        return response()->json(array_merge(
            ['message' => $data['channel'] === 'email'
                ? 'A verification code was sent to your email address.'
                : 'A verification code was sent to your mobile number.'],
            $this->verification->payload($token, $challenge, $user, $codes),
        ));
    }

    /**
     * Step 6 ("Change email / number"): allows fixing a mistyped email or PH mobile
     * number on an unverified registration account and sends a new code immediately.
     */
    public function updateContact(Request $request): JsonResponse
    {
        $data = $request->validate([
            'challenge_token' => ['required', 'string'],
            'channel' => ['required', 'in:email,phone'],
            'value' => ['required', 'string', 'max:255'],
        ]);

        $token = $data['challenge_token'];
        $challenge = $this->verification->getChallenge($token);
        if (! $challenge) {
            throw ValidationException::withMessages([
                'challenge_token' => ['This verification session has expired. Please sign in to continue.'],
            ]);
        }

        $this->verification->assertPurpose($challenge, 'register');
        $user = $this->verification->userFor($challenge);

        if (! $user->isUnverified()) {
            throw ValidationException::withMessages([
                'channel' => ['Contact changes during verification are only available before submitting your account.'],
            ]);
        }

        $channel = $data['channel'];
        $verifiedAt = $channel === 'email' ? $user->email_verified_at : $user->phone_verified_at;
        if ($verifiedAt !== null) {
            throw ValidationException::withMessages(['channel' => ['This contact is already verified.']]);
        }

        $value = trim($data['value']);

        if ($channel === 'email') {
            $request->merge(['email' => $value]);
            $request->validate([
                'email' => ['required', 'email', 'max:255', Rule::unique('users', 'email')->ignore($user->id)],
            ]);
        } else {
            $cleaned = preg_replace('/[\s\-()]+/', '', $value) ?? '';
            $request->merge(['phone' => $cleaned]);
            $request->validate([
                'phone' => ['required', 'string', 'regex:'.self::PH_MOBILE_REGEX],
            ], [
                'phone.regex' => 'Enter a Philippine mobile number, for example 0917 123 4567.',
            ]);

            $exists = User::query()
                ->whereIn('phone', app(SmsService::class)->candidates($cleaned))
                ->where('id', '!=', $user->id)
                ->exists();

            if ($exists) {
                throw ValidationException::withMessages([
                    'value' => ['That mobile number is already linked to another CropDirect account.'],
                ]);
            }

            $value = $cleaned;
        }

        $codes = $this->verification->updateContactAndSend($token, $challenge, $user, $channel, $value);

        return response()->json(array_merge(
            ['message' => $channel === 'email'
                ? 'Email updated. A new verification code was sent.'
                : 'Mobile number updated. A new verification code was sent.'],
            $this->verification->payload($token, $challenge, $user->fresh(), $codes),
        ));
    }

    /**
     * Complete verification for sign-up (Email OR Mobile is enough), password
     * login 2FA (Email OR Mobile), or legacy social phone verification.
     */
    public function verifyLogin(Request $request): JsonResponse
    {
        $data = $request->validate([
            'challenge_token' => ['required', 'string'],
            'channel' => ['nullable', 'in:email,phone'],
            'code' => ['nullable', 'string'],
            'email_code' => ['nullable', 'string'],
            'sms_code' => ['nullable', 'string'],
            'phone' => ['nullable', 'string', 'max:20'],
            'auto_submit' => ['nullable', 'boolean'],
        ]);

        $token = $data['challenge_token'];
        $challenge = $this->verification->getChallenge($token);
        if (! $challenge) {
            throw ValidationException::withMessages([
                'challenge_token' => ['This code has expired. Request a new one.'],
            ]);
        }

        $purpose = $challenge['purpose'] ?? null;
        if (! in_array($purpose, ['login_2fa', 'register', 'social_login'], true)) {
            $this->verification->assertPurpose($challenge, 'login_2fa');
        }

        $user = $this->verification->userFor($challenge);

        // Allow adding a mobile number mid-flow if required.
        if (! empty($challenge['phone_required']) && ! $user->phone && $request->filled('phone')) {
            $cleaned = preg_replace('/[\s\-()]+/', '', (string) $data['phone']) ?? '';
            $request->merge(['phone' => $cleaned]);
            $request->validate([
                'phone' => ['required', 'string', 'regex:'.self::PH_MOBILE_REGEX],
            ], [
                'phone.regex' => 'Enter a Philippine mobile number, for example 0917 123 4567.',
            ]);

            $exists = User::query()
                ->whereIn('phone', app(SmsService::class)->candidates($cleaned))
                ->where('id', '!=', $user->id)
                ->exists();

            if ($exists) {
                throw ValidationException::withMessages([
                    'phone' => ['That mobile number is already linked to another CropDirect account.'],
                ]);
            }

            $codes = $this->verification->attachPhone($token, $challenge, $user, $cleaned);

            return response()->json(array_merge(
                ['message' => 'Mobile number saved. Enter the SMS code we just sent.'],
                $this->verification->payload($token, $challenge, $user, $codes),
            ));
        }

        // Normalize either { channel, code } or legacy { email_code, sms_code }.
        $emailCode = $data['email_code'] ?? (($data['channel'] ?? null) === 'email' ? ($data['code'] ?? null) : null);
        $smsCode = $data['sms_code'] ?? (($data['channel'] ?? null) === 'phone' ? ($data['code'] ?? null) : null);

        if (empty($emailCode) && empty($smsCode)) {
            throw ValidationException::withMessages([
                'email_code' => ['Enter the code sent to your email address or mobile number.'],
            ]);
        }

        foreach (['email' => $emailCode, 'phone' => $smsCode] as $channel => $code) {
            if (! empty($code)) {
                $this->verification->verifyCode($token, $challenge, $channel, $code);
            }
        }
        foreach (['email' => $emailCode, 'phone' => $smsCode] as $channel => $code) {
            if (! empty($code)) {
                $this->verification->markVerified($user, $channel);
            }
        }

        $this->verification->forget($token);

        // For sign-up: once verified and documents exist, move to Pending approval when auto_submit is enabled (default true).
        if ($purpose === 'register') {
            $autoSubmit = $request->has('auto_submit') ? $request->boolean('auto_submit') : true;

            if ($autoSubmit && $user->isUnverified() && $user->hasRegistrationDocuments()) {
                $user->verification = 'pending';
                $user->verification_reason = null;
                $user->save();

                return $this->authenticatedResponse(
                    $request,
                    $user->fresh(),
                    'Your documents are being checked. We will notify you when your account is approved.',
                );
            }

            return response()->json([
                'message' => 'Verification confirmed. Press Submit to send your account for approval.',
                'contact_verified' => true,
                'user' => $user->fresh()->accountDetails(),
            ]);
        }

        return $this->authenticatedResponse(
            $request,
            $user->fresh(),
            'Login verified successfully',
        );
    }

    public function resend(Request $request): JsonResponse
    {
        $data = $request->validate([
            'challenge_token' => ['required', 'string'],
            'channel' => ['required', 'in:email,phone'],
        ]);

        $token = $data['challenge_token'];
        $challenge = $this->verification->getChallenge($token);
        if (! $challenge) {
            throw ValidationException::withMessages([
                'challenge_token' => ['This code has expired. Request a new one.'],
            ]);
        }

        $user = $this->verification->userFor($challenge);
        $codes = $this->verification->resend($token, $challenge, $data['channel'], $user);

        return response()->json(array_merge(
            ['message' => 'A new verification code has been sent.'],
            $this->verification->payload($token, $challenge, $user, $codes),
        ));
    }
}
