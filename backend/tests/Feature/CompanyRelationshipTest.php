<?php

namespace Tests\Feature;

use App\Models\FarmBusiness;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class CompanyRelationshipTest extends TestCase
{
    use RefreshDatabase;

    public function test_a_user_can_be_assigned_to_a_company_and_company_can_have_multiple_users(): void
    {
        $admin = User::factory()->admin()->create();
        $company = FarmBusiness::create([
            'business_name' => 'Sibugay Farms',
            'business_type' => 'Cooperative',
            'owner_user_id' => null,
        ]);
        $first = User::factory()->buyer()->create();
        $second = User::factory()->manager()->create();

        $this->actingAs($admin, 'sanctum')
            ->patchJson("/api/users/{$first->id}", ['company_id' => $company->id])
            ->assertOk()
            ->assertJsonPath('company_id', $company->id)
            ->assertJsonPath('company.business_name', 'Sibugay Farms');
        $this->patchJson("/api/users/{$second->id}", ['company_id' => $company->id])
            ->assertOk()
            ->assertJsonPath('company_id', $company->id);

        $this->assertEqualsCanonicalizing(
            [$first->id, $second->id],
            $company->users()->pluck('users.id')->all(),
        );

        $company->update(['owner_user_id' => $first->id]);
        $first->forceDelete();

        $this->assertDatabaseHas('farm_businesses', [
            'id' => $company->id,
            'owner_user_id' => null,
        ]);
        $this->assertDatabaseHas('users', [
            'id' => $second->id,
            'company_id' => $company->id,
        ]);
    }

    public function test_registration_stores_company_profile_on_the_company_record(): void
    {
        $response = $this->postJson('/api/register', [
            'first_name' => 'Jamie',
            'last_name' => 'Farmer',
            'birthdate' => '1990-01-01',
            'email' => 'jamie@example.test',
            'phone' => '09181234567',
            'password' => 'test-password',
            'password_confirmation' => 'test-password',
            'role' => 'business_owner',
            'company_name' => 'Jamie Farm',
            'business_type' => 'Sole Proprietorship',
            'registration_number' => '123456789',
            'tin' => '987654321',
            'tin_dti_number' => '123456789',
            'street' => 'Farm Road',
            'barangay' => 'Central',
            'city_municipality' => 'Ipil',
            'province' => 'Zamboanga Sibugay',
            'region' => 'Region IX',
            'postal_code' => '7001',
            'personal_street' => 'Apartment 4',
            'personal_barangay' => 'Downtown',
            'personal_city_municipality' => 'Ipil',
            'personal_province' => 'Zamboanga Sibugay',
            'personal_region' => 'Region IX',
            'personal_postal_code' => '7001',
        ])->assertCreated();

        $user = User::findOrFail($response->json('user.id'));
        $this->assertNotNull($user->company_id);
        $this->assertSame('Jamie Farm', $user->company->business_name);
        $this->assertSame('Jamie Farm', $response->json('user.company_name'));
        $this->assertSame('Farm Road', $user->company->street);
        $this->assertSame('Apartment 4', $response->json('user.personal_street'));
        $this->assertDatabaseHas('farm_businesses', [
            'id' => $user->company_id,
            'business_type' => 'Sole Proprietorship',
            'tin_dti_number' => '123456789',
            'municipality' => 'Ipil',
            'postal_code' => '7001',
        ]);
        $this->assertDatabaseHas('users', [
            'id' => $user->id,
            'personal_street' => 'Apartment 4',
            'personal_barangay' => 'Downtown',
            'personal_city_municipality' => 'Ipil',
        ]);
    }

    public function test_admin_can_create_a_business_owner_and_assign_a_manager_to_their_business(): void
    {
        $admin = User::factory()->admin()->create();

        $ownerResponse = $this->actingAs($admin, 'sanctum')->postJson('/api/users', [
            'first_name' => 'Casey',
            'last_name' => 'Owner',
            'email' => 'casey.owner@example.test',
            'password' => 'test-password',
            'registration_number' => '123456789',
            'tin' => '987654321',
            'role' => 'business_owner',
            'company_name' => 'Casey Mango Farm',
            'business_type' => 'Sole Proprietorship',
            'tin_dti_number' => '123456789',
            'street' => 'Farm Road',
            'barangay' => 'Central',
            'city_municipality' => 'Ipil',
            'province' => 'Zamboanga Sibugay',
            'region' => 'Region IX',
            'postal_code' => '7001',
        ])->assertCreated();

        $ownerId = $ownerResponse->json('id');
        $businessId = $ownerResponse->json('company_id');
        $this->assertDatabaseHas('farm_businesses', [
            'id' => $businessId,
            'owner_user_id' => $ownerId,
        ]);
        $this->assertDatabaseHas('role_user', [
            'user_id' => $ownerId,
            'business_id' => $businessId,
            'status' => 'approved',
        ]);

        $managerResponse = $this->postJson('/api/users', [
            'first_name' => 'Morgan',
            'last_name' => 'Manager',
            'email' => 'morgan.manager@example.test',
            'password' => 'test-password',
            'role' => 'manager',
            'company_id' => $businessId,
        ])->assertCreated()
            ->assertJsonPath('company_id', $businessId)
            ->assertJsonPath('company.business_name', 'Casey Mango Farm');
        $this->assertDatabaseHas('role_user', [
            'user_id' => $managerResponse->json('id'),
            'business_id' => $businessId,
            'status' => 'approved',
        ]);

        $unownedBusiness = FarmBusiness::create([
            'business_name' => 'Unowned Farm',
            'owner_user_id' => null,
        ]);
        $this->postJson('/api/users', [
            'first_name' => 'Riley',
            'last_name' => 'Manager',
            'email' => 'riley.manager@example.test',
            'password' => 'test-password',
            'role' => 'manager',
            'company_id' => $unownedBusiness->id,
        ])->assertUnprocessable();
    }
}
