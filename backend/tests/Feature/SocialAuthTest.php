<?php

namespace Tests\Feature;

use App\Models\User;
use Database\Seeders\DatabaseSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Http;
use Tests\TestCase;

class SocialAuthTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->seed(DatabaseSeeder::class);

        config([
            'services.supabase.url' => 'https://test-project.supabase.co',
            'services.supabase.anon_key' => 'test-anon-key',
        ]);
    }

    /** @param array<string, mixed> $overrides */
    protected function fakeSupabaseUser(array $overrides = []): void
    {
        Http::fake([
            'test-project.supabase.co/auth/v1/user' => Http::response(array_merge([
                'id' => 'supabase-user-1',
                'email' => 'google.user@gmail.com',
                'user_metadata' => [
                    'full_name' => 'Maria Santos',
                    'given_name' => 'Maria',
                    'family_name' => 'Santos',
                ],
                'app_metadata' => ['provider' => 'google'],
            ], $overrides)),
        ]);
    }

    public function test_new_social_user_is_created_and_finishes_phone_verification(): void
    {
        $this->fakeSupabaseUser();

        $response = $this->postJson('/api/auth/social', ['access_token' => 'supabase-jwt']);

        $response->assertOk()
            ->assertJsonPath('verification_required', true)
            ->assertJsonPath('flow', 'social_login')
            ->assertJsonPath('phone_required', true)
            ->assertJsonMissingPath('token');

        $user = User::where('email', 'google.user@gmail.com')->firstOrFail();
        $this->assertSame('Maria', $user->first_name);
        $this->assertSame('Santos', $user->last_name);
        $this->assertSame('buyer', $user->role);
        $this->assertNotNull($user->email_verified_at);
        $this->assertNull($user->phone);

        // Step 1: supply the mobile number; an SMS code is sent to it.
        $challenge = $response->json('challenge_token');
        $withPhone = $this->postJson('/api/verification/login', [
            'challenge_token' => $challenge,
            'phone' => '09175551234',
        ]);

        $withPhone->assertOk()
            ->assertJsonPath('phone_required', false)
            ->assertJsonPath('destination.phone', '+63 9•• ••• 1234');

        // Step 2: only the SMS code is needed — the provider already verified email.
        $verified = $this->postJson('/api/verification/login', [
            'challenge_token' => $challenge,
            'sms_code' => $withPhone->json('codes.phone'),
        ]);

        $verified->assertOk()->assertJsonStructure(['message', 'user', 'token']);

        $user->refresh();
        $this->assertSame('639175551234', $user->phone);
        $this->assertNotNull($user->phone_verified_at);

        $this->withHeader('Authorization', "Bearer {$verified->json('token')}")
            ->getJson('/api/user')
            ->assertOk()
            ->assertJsonPath('email', 'google.user@gmail.com');
    }

    public function test_social_signup_with_manager_intent_requires_seller_approval(): void
    {
        $this->fakeSupabaseUser();

        $this->postJson('/api/auth/social', [
            'access_token' => 'supabase-jwt',
            'role' => 'manager',
        ])->assertOk();

        $user = User::where('email', 'google.user@gmail.com')->firstOrFail();
        $this->assertSame('buyer', $user->role);
        $this->assertSame('pending', $user->verification);
    }

    public function test_existing_social_user_with_phone_gets_a_token_immediately(): void
    {
        $existing = User::where('role', 'buyer')->firstOrFail();
        $existing->update(['email_verified_at' => null, 'phone' => '639171234567']);
        $this->fakeSupabaseUser(['email' => $existing->email]);

        $response = $this->postJson('/api/auth/social', ['access_token' => 'supabase-jwt']);

        $response->assertOk()
            ->assertJsonStructure(['message', 'user', 'token'])
            ->assertJsonMissingPath('challenge_token');

        $this->assertNotNull($existing->refresh()->email_verified_at);
        $this->assertSame(1, User::where('email', $existing->email)->count());
    }

    public function test_invalid_supabase_token_is_rejected(): void
    {
        Http::fake([
            'test-project.supabase.co/auth/v1/user' => Http::response(['message' => 'invalid token'], 401),
        ]);

        $this->postJson('/api/auth/social', ['access_token' => 'forged'])
            ->assertStatus(422)
            ->assertJsonValidationErrors('access_token');

        $this->assertSame(0, User::where('email', 'google.user@gmail.com')->count());
    }

    public function test_social_signin_requires_supabase_configuration(): void
    {
        config(['services.supabase.url' => null, 'services.supabase.anon_key' => null]);

        $this->postJson('/api/auth/social', ['access_token' => 'supabase-jwt'])
            ->assertStatus(422)
            ->assertJsonValidationErrors('access_token');
    }

    public function test_supabase_url_with_rest_path_is_normalized(): void
    {
        config(['services.supabase.url' => 'https://test-project.supabase.co/rest/v1/']);
        $this->fakeSupabaseUser();

        $this->postJson('/api/auth/social', ['access_token' => 'supabase-jwt'])->assertOk();

        Http::assertSent(
            fn ($request) => $request->url() === 'https://test-project.supabase.co/auth/v1/user',
        );
    }

    public function test_social_challenge_cannot_be_completed_without_the_sms_code(): void
    {
        $this->fakeSupabaseUser();

        $challenge = $this->postJson('/api/auth/social', ['access_token' => 'supabase-jwt'])
            ->json('challenge_token');

        $this->postJson('/api/verification/login', [
            'challenge_token' => $challenge,
            'phone' => '09175551234',
        ])->assertOk();

        $this->postJson('/api/verification/login', [
            'challenge_token' => $challenge,
        ])->assertStatus(422)->assertJsonValidationErrors('sms_code');
    }
}
