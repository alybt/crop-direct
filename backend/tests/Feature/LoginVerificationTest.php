<?php

namespace Tests\Feature;

use App\Models\User;
use Database\Seeders\DatabaseSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class LoginVerificationTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->seed(DatabaseSeeder::class);
    }

    public function test_registration_rejects_a_phone_number_already_stored_in_normalized_format(): void
    {
        User::where('email', 'manager@cropdirect.ph')->update(['phone' => '639632464989']);

        $this->postJson('/api/register', [
            'first_name' => 'Ghaffrie',
            'last_name' => 'Sonny',
            'birthdate' => '1999-10-26',
            'email' => 'testbuyer@example.com',
            'phone' => '09632464989',
            'password' => 'secret123',
            'role' => 'buyer',
        ])->assertUnprocessable()
            ->assertJsonValidationErrors('phone');
    }

    public function test_registration_sends_both_codes_and_issues_token_after_verification(): void
    {
        $registered = $this->postJson('/api/register', [
            'first_name' => 'Ana',
            'last_name' => 'Reyes',
            'birthdate' => '1990-01-01',
            'email' => 'ana@example.com',
            'phone' => '09181234567',
            'password' => 'secret123',
            'role' => 'manager',
            'company_name' => 'Farm Group',
            'business_type' => 'Farm',
            'tin_dti_number' => '123456789',
            'street' => 'Farm Road',
            'barangay' => 'Central',
            'city_municipality' => 'Ipil',
            'province' => 'Zamboanga Sibugay',
            'region' => 'Region IX',
            'postal_code' => '7001',
        ]);

        $registered->assertCreated()
            ->assertJsonPath('verification_required', true)
            ->assertJsonPath('flow', 'register')
            ->assertJsonPath('destination.phone', '+63 9•• ••• 4567')
            ->assertJsonMissingPath('token');

        $challenge = $registered->json('challenge_token');
        $codes = $registered->json('codes');
        $this->assertArrayHasKey('email', $codes);
        $this->assertArrayHasKey('phone', $codes);

        $wrongCode = $codes['email'] === '999999' ? '888888' : '999999';
        $this->postJson('/api/verification/login', [
            'challenge_token' => $challenge,
            'email_code' => $wrongCode,
            'sms_code' => $codes['phone'],
        ])->assertStatus(422);

        $verified = $this->postJson('/api/verification/login', [
            'challenge_token' => $challenge,
            'email_code' => $codes['email'],
            'sms_code' => $codes['phone'],
        ]);

        $verified->assertOk()->assertJsonStructure(['message', 'user', 'token']);

        $user = User::where('email', 'ana@example.com')->firstOrFail();
        $this->assertNotNull($user->email_verified_at);
        $this->assertNotNull($user->phone_verified_at);
        $this->assertSame('639181234567', $user->phone);

        $this->withHeader('Authorization', "Bearer {$verified->json('token')}")
            ->getJson('/api/user')
            ->assertOk()
            ->assertJsonPath('email', 'ana@example.com');
    }

    public function test_a_verification_challenge_can_only_be_used_once(): void
    {
        $registered = $this->postJson('/api/register', [
            'first_name' => 'Lito',
            'last_name' => 'Cruz',
            'birthdate' => '1990-01-01',
            'email' => 'lito@example.com',
            'phone' => '09191112222',
            'password' => 'secret123',
            'role' => 'buyer',
        ])->assertCreated();

        $payload = [
            'challenge_token' => $registered->json('challenge_token'),
            'email_code' => $registered->json('codes.email'),
            'sms_code' => $registered->json('codes.phone'),
        ];

        $this->postJson('/api/verification/login', $payload)->assertOk();
        $this->postJson('/api/verification/login', $payload)->assertStatus(422);
    }

    public function test_passwordless_login_with_email_code(): void
    {
        $request = $this->postJson('/api/otp/request', [
            'identifier' => 'buyer@cropdirect.ph',
        ]);

        $request->assertOk()
            ->assertJsonPath('flow', 'otp_login')
            ->assertJsonPath('channels.0', 'email')
            ->assertJsonMissingPath('token');

        $verified = $this->postJson('/api/otp/verify', [
            'challenge_token' => $request->json('challenge_token'),
            'code' => $request->json('codes.email'),
        ]);

        $verified->assertOk()->assertJsonStructure(['message', 'user', 'token']);

        $this->withHeader('Authorization', "Bearer {$verified->json('token')}")
            ->getJson('/api/user')
            ->assertOk()
            ->assertJsonPath('email', 'buyer@cropdirect.ph');
    }

    public function test_passwordless_login_with_mobile_number(): void
    {
        User::where('email', 'manager@cropdirect.ph')->update(['phone' => '09171239876']);

        $request = $this->postJson('/api/otp/request', [
            'identifier' => '+639171239876',
        ]);

        $request->assertOk()
            ->assertJsonPath('flow', 'otp_login')
            ->assertJsonPath('channels.0', 'phone');

        $wrongCode = $request->json('codes.phone') === '000000' ? '111111' : '000000';
        $this->postJson('/api/otp/verify', [
            'challenge_token' => $request->json('challenge_token'),
            'code' => $wrongCode,
        ])->assertStatus(422);

        $this->postJson('/api/otp/verify', [
            'challenge_token' => $request->json('challenge_token'),
            'code' => $request->json('codes.phone'),
        ])->assertOk()->assertJsonStructure(['token']);
    }

    public function test_resend_issues_a_fresh_code(): void
    {
        config(['verification.resend_seconds' => 0]);

        $request = $this->postJson('/api/otp/request', [
            'identifier' => 'admin@cropdirect.ph',
        ])->assertOk();

        $resend = $this->postJson('/api/verification/resend', [
            'challenge_token' => $request->json('challenge_token'),
            'channel' => 'email',
        ])->assertOk();

        $this->assertArrayHasKey('email', $resend->json('codes'));

        // The original code is replaced by the resent one.
        $this->postJson('/api/otp/verify', [
            'challenge_token' => $request->json('challenge_token'),
            'code' => $request->json('codes.email'),
        ])->assertStatus(422);

        $this->postJson('/api/otp/verify', [
            'challenge_token' => $request->json('challenge_token'),
            'code' => $resend->json('codes.email'),
        ])->assertOk();
    }

    public function test_password_login_can_be_verified_with_the_email_code_only(): void
    {
        // Seeded accounts have no phone number; the email code alone is enough.
        $login = $this->postJson('/api/login', [
            'email' => 'buyer@cropdirect.ph',
            'password' => 'password123',
        ])->assertOk();

        $verified = $this->postJson('/api/verification/login', [
            'challenge_token' => $login->json('challenge_token'),
            'email_code' => $login->json('codes.email'),
        ]);

        $verified->assertOk()->assertJsonStructure(['message', 'user', 'token']);

        $user = User::where('email', 'buyer@cropdirect.ph')->firstOrFail();
        $this->assertNotNull($user->email_verified_at);
        $this->assertNull($user->phone);
    }

    public function test_password_login_can_be_verified_with_the_sms_code_only(): void
    {
        User::where('email', 'manager@cropdirect.ph')->update(['phone' => '639171239876']);

        $login = $this->postJson('/api/login', [
            'email' => 'manager@cropdirect.ph',
            'password' => 'password123',
        ])->assertOk();

        $verified = $this->postJson('/api/verification/login', [
            'challenge_token' => $login->json('challenge_token'),
            'sms_code' => $login->json('codes.phone'),
        ]);

        $verified->assertOk()->assertJsonStructure(['token']);
        $this->assertNotNull(User::where('email', 'manager@cropdirect.ph')->firstOrFail()->phone_verified_at);
    }

    public function test_password_login_requires_at_least_one_code(): void
    {
        $login = $this->postJson('/api/login', [
            'email' => 'buyer@cropdirect.ph',
            'password' => 'password123',
        ])->assertOk();

        $this->postJson('/api/verification/login', [
            'challenge_token' => $login->json('challenge_token'),
        ])->assertStatus(422)->assertJsonValidationErrors('email_code');
    }

    public function test_supplying_both_codes_still_checks_both(): void
    {
        User::where('email', 'manager@cropdirect.ph')->update(['phone' => '639171239876']);

        $login = $this->postJson('/api/login', [
            'email' => 'manager@cropdirect.ph',
            'password' => 'password123',
        ])->assertOk();

        $wrongCode = $login->json('codes.email') === '999999' ? '888888' : '999999';
        $this->postJson('/api/verification/login', [
            'challenge_token' => $login->json('challenge_token'),
            'email_code' => $wrongCode,
            'sms_code' => $login->json('codes.phone'),
        ])->assertStatus(422);
    }
}
