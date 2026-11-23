<?php

namespace Tests\Feature;

use App\Models\Crop;
use App\Models\User;
use Database\Seeders\DatabaseSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class CropDirectApiTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->seed(DatabaseSeeder::class);
    }

    public function test_auth_login_and_fetch_user(): void
    {
        // Password login now issues a verification challenge first. Seeded accounts
        // have no phone number, so the first step is to supply and verify one.
        $login = $this->postJson('/api/login', [
            'email' => 'admin@cropdirect.ph',
            'password' => 'password123',
        ]);

        $login->assertStatus(200)
            ->assertJsonPath('verification_required', true)
            ->assertJsonPath('phone_required', true)
            ->assertJsonMissingPath('token');

        $challenge = $login->json('challenge_token');

        $phoneStep = $this->postJson('/api/verification/login', [
            'challenge_token' => $challenge,
            'phone' => '09171234567',
            'email_code' => $login->json('codes.email'),
        ]);

        $phoneStep->assertStatus(200)
            ->assertJsonPath('phone_required', false)
            ->assertJsonMissingPath('token');

        $verified = $this->postJson('/api/verification/login', [
            'challenge_token' => $challenge,
            'email_code' => $login->json('codes.email'),
            'sms_code' => $phoneStep->json('codes.phone'),
        ]);

        $verified->assertStatus(200)->assertJsonStructure(['message', 'user', 'token']);

        $userResponse = $this->withHeader('Authorization', "Bearer {$verified->json('token')}")
            ->getJson('/api/user');

        $userResponse->assertStatus(200)
            ->assertJsonPath('email', 'admin@cropdirect.ph')
            ->assertJsonPath('phone', '639171234567');
    }

    public function test_crops_crud_api(): void
    {
        // Index
        $response = $this->getJson('/api/crops');
        $response->assertStatus(200);

        // Store
        $createResponse = $this->postJson('/api/crops', [
            'crop_name' => 'Ampalaya (Bitter Gourd)',
        ]);
        $createResponse->assertStatus(201)
            ->assertJsonPath('crop_name', 'Ampalaya (Bitter Gourd)');
        $cropId = $createResponse->json('id');

        // Show
        $showResponse = $this->getJson("/api/crops/{$cropId}");
        $showResponse->assertStatus(200)
            ->assertJsonPath('crop_name', 'Ampalaya (Bitter Gourd)');

        // Update
        $updateResponse = $this->putJson("/api/crops/{$cropId}", [
            'crop_name' => 'Ampalaya Native',
        ]);
        $updateResponse->assertStatus(200)
            ->assertJsonPath('crop_name', 'Ampalaya Native');

        // Destroy
        $deleteResponse = $this->deleteJson("/api/crops/{$cropId}");
        $deleteResponse->assertStatus(204);
    }

    public function test_chats_conversation_endpoint(): void
    {
        $users = User::take(2)->get();
        $this->assertCount(2, $users);

        $response = $this->getJson("/api/chats/conversation/{$users[0]->id}/{$users[1]->id}");
        $response->assertStatus(200);
    }
}
