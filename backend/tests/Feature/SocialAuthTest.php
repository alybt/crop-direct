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

    public function test_new_social_user_completes_profile_and_uploads_id_without_sms(): void
    {
        \Illuminate\Support\Facades\Storage::fake('local');
        $this->fakeSupabaseUser();

        $response = $this->postJson('/api/auth/social', ['access_token' => 'supabase-jwt'])
            ->assertCreated()
            ->assertJsonPath('next_step', 'personal')
            ->assertJsonPath('skip_verification', true)
            ->assertJsonMissingPath('challenge_token');

        $user = User::where('email', 'google.user@gmail.com')->firstOrFail();
        $this->assertSame('Maria', $user->first_name);
        $this->assertSame('Santos', $user->last_name);
        $this->assertSame('buyer', $user->role);
        $this->assertNotNull($user->email_verified_at);
        $this->assertNull($user->phone);

        $this->withToken($response->json('token'));
        $this->getJson('/api/branches')->assertForbidden();
        $this->postJson('/api/register/complete-profile', [
            'role' => 'buyer',
            'first_name' => 'Maria',
            'last_name' => 'Santos',
            'birthdate' => '1990-01-01',
            'phone' => '09175551234',
            'street' => 'Farm Road',
            'barangay' => 'Central',
            'city_municipality' => 'Ipil',
            'province' => 'Zamboanga Sibugay',
            'region' => 'Region IX',
            'postal_code' => '7001',
        ])->assertOk()->assertJsonPath('next_step', 'documents');

        $this->postJson('/api/register/submit')->assertUnprocessable();
        $this->postJson('/api/documents', [
            'document_type' => 'Passport',
            'document_category' => 'valid_id',
            'file' => \Illuminate\Http\UploadedFile::fake()->create('id.pdf', 10, 'application/pdf'),
        ])->assertCreated();

        $finished = $this->postJson('/api/register/submit')
            ->assertOk()->assertJsonPath('user.verification', 'pending')->assertJsonStructure(['token']);
        $this->assertSame('639175551234', $user->refresh()->phone);
        $this->assertNull($user->phone_verified_at);
        $this->withToken($finished->json('token'))->getJson('/api/user')
            ->assertOk()->assertJsonPath('email', 'google.user@gmail.com');
    }

    public function test_public_social_signup_cannot_grant_manager_role_without_invitation(): void
    {
        $this->fakeSupabaseUser();

        $draft = $this->postJson('/api/auth/social', [
            'access_token' => 'supabase-jwt',
            'role' => 'manager',
        ])->assertCreated()->assertJsonPath('user.role', 'buyer');

        $this->withToken($draft->json('token'))->postJson('/api/register/complete-profile', [
            'role' => 'manager',
            'first_name' => 'Maria',
            'last_name' => 'Santos',
            'birthdate' => '1990-01-01',
            'phone' => '09175551234',
        ])->assertUnprocessable()->assertJsonValidationErrors('invitation_code');
        $this->assertDatabaseMissing('users', ['email' => 'google.user@gmail.com', 'role' => 'manager']);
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

        $this->postJson('/api/auth/social', ['access_token' => 'supabase-jwt'])->assertCreated();

        Http::assertSent(
            fn ($request) => $request->url() === 'https://test-project.supabase.co/auth/v1/user',
        );
    }

    public function test_fully_registered_account_cannot_restart_social_role_selection(): void
    {
        $user = User::where('role', 'buyer')->firstOrFail();
        $this->withToken($user->createToken('test')->plainTextToken)
            ->postJson('/api/register/complete-profile', ['role' => 'business_owner'])
            ->assertForbidden();
    }
}
