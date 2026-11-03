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
        $response = $this->postJson('/api/login', [
            'email' => 'admin@cropdirect.ph',
            'password' => 'password123',
        ]);

        $response->assertStatus(200)
            ->assertJsonStructure(['message', 'user', 'token']);

        $token = $response->json('token');

        $userResponse = $this->withHeader('Authorization', "Bearer {$token}")
            ->getJson('/api/user');

        $userResponse->assertStatus(200)
            ->assertJsonPath('email', 'admin@cropdirect.ph');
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
