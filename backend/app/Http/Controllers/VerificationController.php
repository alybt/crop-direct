<?php

namespace App\Http\Controllers;

use App\Http\Controllers\Concerns\IssuesAuthTokens;
use App\Models\User;
use App\Services\SmsService;
use App\Services\VerificationService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\ValidationException;

class VerificationController extends Controller
{
    use IssuesAuthTokens;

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
            // Older accounts may have been saved in the local 09XXXXXXXXX format.
            $user = User::whereIn('phone', app(SmsService::class)->candidates($identifier))->first();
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
                'challenge_token' => ['This sign-in request has expired. Please request a new code.'],
            ]);
        }

        $this->verification->assertPurpose($challenge, 'otp_login');
        $user = $this->verification->userFor($challenge);
        $channel = $challenge['channels'][0];

        $this->verification->verifyCode($data['challenge_token'], $challenge, $channel, $data['code']);
        $this->verification->markVerified($user, $channel);
        $this->verification->forget($data['challenge_token']);

        return $this->authenticatedResponse($request, $user, 'Signed in with your verification code');
    }

    /**
     * Complete a password challenge (either the email or the SMS code),
     * finish registration (both codes), or complete a social sign-in (SMS only).
     * Accounts without a mobile number can supply one here first.
     */
    public function verifyLogin(Request $request): JsonResponse
    {
        $data = $request->validate([
            'challenge_token' => ['required', 'string'],
            'email_code' => ['nullable', 'string'],
            'sms_code' => ['nullable', 'string'],
            'phone' => ['nullable', 'string', 'max:20'],
        ]);

        $token = $data['challenge_token'];
        $challenge = $this->verification->getChallenge($token);
        if (! $challenge) {
            throw ValidationException::withMessages([
                'challenge_token' => ['This verification request has expired. Please sign in again.'],
            ]);
        }

        if (! in_array($challenge['purpose'] ?? null, ['login_2fa', 'register', 'social_login'], true)) {
            $this->verification->assertPurpose($challenge, 'login_2fa');
        }

        $user = $this->verification->userFor($challenge);
        $purpose = $challenge['purpose'];
        $social = $purpose === 'social_login';

        // Accounts without a mobile number can add one here. For social sign-in
        // the number is required; for password sign-in it is optional — the
        // email code alone is enough.
        if (! empty($challenge['phone_required']) && ! $user->phone) {
            if ($social || $request->filled('phone')) {
                $request->validate([
                    'phone' => [
                        'required',
                        'regex:/^(?:\+?63|0)?9\d{9}$/',
                        'unique:users,phone',
                    ],
                ]);

                $codes = $this->verification->attachPhone($token, $challenge, $user, $data['phone']);

                return response()->json(array_merge(
                    ['message' => 'Mobile number saved. Enter the SMS code we just sent.'],
                    $this->verification->payload($token, $challenge, $user, $codes),
                ));
            }
        }

        if ($purpose === 'register') {
            $request->validate([
                'email_code' => ['required', 'string'],
                'sms_code' => ['required', 'string'],
            ]);

            $this->verification->verifyCode($token, $challenge, 'email', $data['email_code']);
            $this->verification->verifyCode($token, $challenge, 'phone', $data['sms_code']);
            $this->verification->markVerified($user, 'email');
            $this->verification->markVerified($user, 'phone');
        } elseif ($social) {
            // Social sign-ins already proved email ownership through the provider,
            // so only the SMS code is required.
            $request->validate([
                'sms_code' => ['required', 'string'],
            ]);

            $this->verification->verifyCode($token, $challenge, 'phone', $data['sms_code']);
            $this->verification->markVerified($user, 'phone');
        } else {
            // Password sign-in: either the email code or the SMS code is enough.
            $request->validate([
                'email_code' => ['nullable', 'string'],
                'sms_code' => ['nullable', 'string'],
            ]);

            if (empty($data['email_code']) && empty($data['sms_code'])) {
                throw ValidationException::withMessages([
                    'email_code' => ['Enter the code sent to your email address, or the code sent to your mobile number.'],
                ]);
            }

            foreach (['email' => $data['email_code'] ?? null, 'phone' => $data['sms_code'] ?? null] as $channel => $code) {
                if (! empty($code)) {
                    $this->verification->verifyCode($token, $challenge, $channel, $code);
                    $this->verification->markVerified($user, $channel);
                }
            }
        }

        $this->verification->forget($token);

        return $this->authenticatedResponse(
            $request,
            $user,
            $purpose === 'register' ? 'Account verified successfully' : 'Login verified successfully',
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
                'challenge_token' => ['This verification request has expired. Please sign in again.'],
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
