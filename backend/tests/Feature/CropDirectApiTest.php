<?php

namespace Tests\Feature;

use App\Models\Crop;
use App\Models\CropCategory;
use App\Models\User;
use Database\Seeders\DatabaseSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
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

    public function test_admin_can_save_and_find_a_middle_name_and_the_user_can_remove_it(): void
    {
        Sanctum::actingAs(User::where('email', 'admin@cropdirect.ph')->firstOrFail());

        $id = $this->postJson('/api/users', [
            'first_name' => 'Maria',
            'middle_name' => '  Clarabelle  ',
            'last_name' => 'Santos',
            'email' => 'middle-name@example.test',
            'password' => 'test-password',
            'role' => 'buyer',
        ])->assertCreated()->assertJsonPath('middle_name', 'Clarabelle')->json('id');
        $this->getJson('/api/users?search=Clarabelle')
            ->assertOk()->assertJsonCount(1)->assertJsonPath('0.id', $id);

        $user = User::findOrFail($id);
        $this->assertSame('Maria Clarabelle Santos', $user->full_name);
        Sanctum::actingAs($user);
        $this->patchJson("/api/users/{$id}", ['middle_name' => null])
            ->assertOk()->assertJsonPath('middle_name', null);
        $this->assertSame('Maria Santos', $user->fresh()->full_name);
    }

    public function test_crops_crud_api(): void
    {
        Sanctum::actingAs(User::where('role', 'admin')->firstOrFail());
        $category = CropCategory::where('slug', 'fruits')->firstOrFail();

        // Index
        $response = $this->getJson('/api/crops');
        $response->assertStatus(200);

        // Store with the full generic catalogue payload
        $createResponse = $this->postJson('/api/crops', [
            'crop_name' => 'Ampalaya (Bitter Gourd)',
            'crop_category_id' => $category->id,
            'scientific_name' => 'Momordica charantia',
            'crop_type' => 'vegetable',
            'harvest_model' => 'continuous_harvest',
        ]);
        $createResponse->assertStatus(201)
            ->assertJsonPath('crop_name', 'Ampalaya (Bitter Gourd)')
            ->assertJsonPath('crop_category_id', $category->id)
            ->assertJsonPath('category_name', 'Fruits')
            ->assertJsonPath('scientific_name', 'Momordica charantia')
            ->assertJsonPath('crop_type', 'vegetable')
            ->assertJsonPath('harvest_model', 'continuous_harvest');
        $cropId = $createResponse->json('id');

        // Show
        $showResponse = $this->getJson("/api/crops/{$cropId}");
        $showResponse->assertStatus(200)
            ->assertJsonPath('crop_name', 'Ampalaya (Bitter Gourd)');

        // Update (partial payloads are allowed)
        $updateResponse = $this->putJson("/api/crops/{$cropId}", [
            'crop_name' => 'Ampalaya Native',
            'harvest_model' => 'one_time',
        ]);
        $updateResponse->assertStatus(200)
            ->assertJsonPath('crop_name', 'Ampalaya Native')
            ->assertJsonPath('harvest_model', 'one_time')
            ->assertJsonPath('crop_type', 'vegetable');

        // Destroy
        $deleteResponse = $this->deleteJson("/api/crops/{$cropId}");
        $deleteResponse->assertStatus(204);
    }

    public function test_crops_validate_and_filter_harvest_models(): void
    {
        Sanctum::actingAs(User::where('role', 'admin')->firstOrFail());
        $this->postJson('/api/crops', [
            'crop_name' => 'Unknown harvest',
            'harvest_model' => 'yearly',
        ])->assertStatus(422)->assertJsonValidationErrors('harvest_model');

        $this->postJson('/api/crops', [
            'crop_name' => 'Unknown type',
            'crop_type' => 'mineral',
        ])->assertStatus(422)->assertJsonValidationErrors('crop_type');

        $this->getJson('/api/crops?harvest_model=continuous_harvest')
            ->assertStatus(200)
            ->assertJsonCount(1);

        $this->getJson('/api/crops?crop_type=root_crop')
            ->assertStatus(200)
            ->assertJsonCount(1);
    }

    public function test_crop_categories_crud_api(): void
    {
        Sanctum::actingAs(User::where('role', 'admin')->firstOrFail());
        $createResponse = $this->postJson('/api/crop-categories', [
            'name' => 'Herbs & Spices',
        ]);
        $createResponse->assertStatus(201)
            ->assertJsonPath('name', 'Herbs & Spices')
            ->assertJsonPath('slug', 'herbs-spices');
        $categoryId = $createResponse->json('id');

        $this->getJson('/api/crop-categories')->assertStatus(200);
        $this->getJson("/api/crop-categories/{$categoryId}")
            ->assertStatus(200)
            ->assertJsonPath('slug', 'herbs-spices');

        $this->putJson("/api/crop-categories/{$categoryId}", [
            'name' => 'Culinary Herbs',
        ])->assertStatus(200)->assertJsonPath('slug', 'culinary-herbs');

        $this->deleteJson("/api/crop-categories/{$categoryId}")->assertStatus(204);
    }

    public function test_chats_conversation_endpoint(): void
    {
        $users = User::take(2)->get();
        $this->assertCount(2, $users);

        $this->getJson("/api/chats/conversation/{$users[0]->id}/{$users[1]->id}")->assertUnauthorized();
        Sanctum::actingAs($users[0]);
        $response = $this->getJson("/api/chats/conversation/{$users[0]->id}/{$users[1]->id}");
        $response->assertStatus(200);
    }
}
