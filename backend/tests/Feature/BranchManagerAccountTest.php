<?php

namespace Tests\Feature;

use App\Models\Branch;
use App\Models\User;
use Database\Seeders\DatabaseSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class BranchManagerAccountTest extends TestCase
{
    use RefreshDatabase;

    private User $owner;

    protected function setUp(): void
    {
        parent::setUp();
        $this->seed(DatabaseSeeder::class);
        $this->owner = User::where('email', 'owner@cropdirect.ph')->firstOrFail();
    }

    private function payload(array $overrides = []): array
    {
        return array_merge([
            'first_name' => 'Ana',
            'last_name' => 'Villanueva',
            'email' => 'ana.manager@example.com',
            'password' => 'secret123',
        ], $overrides);
    }

    public function test_owner_creates_a_ready_to_use_manager_account(): void
    {
        Sanctum::actingAs($this->owner);

        $response = $this->postJson('/api/branches/managers', $this->payload())->assertCreated();

        $manager = User::where('email', 'ana.manager@example.com')->firstOrFail();
        $this->assertSame('manager', $manager->role);
        $this->assertSame('verified', $manager->verification);
        $this->assertSame($this->owner->id, (int) $manager->created_by_owner_id);
        $this->assertSame('Santos Mango Farms', $manager->company_name);
        $this->assertTrue($manager->sellerApproved());
        $this->assertSame('approved', $response->json('seller_status'));
    }

    public function test_owner_can_then_assign_the_new_manager_to_a_branch(): void
    {
        Sanctum::actingAs($this->owner);
        $managerId = $this->postJson('/api/branches/managers', $this->payload())->json('id');

        $branch = Branch::create(['owner_id' => $this->owner->id, 'name' => 'New Branch']);

        $this->patchJson("/api/branches/{$branch->id}", ['manager_id' => $managerId])->assertOk();
        $this->assertSame($managerId, $branch->fresh()->manager_id);
    }

    public function test_owner_only_lists_managers_they_created(): void
    {
        Sanctum::actingAs($this->owner);
        $this->postJson('/api/branches/managers', $this->payload())->assertCreated();

        $otherOwner = User::factory()->create(['role' => 'business_owner', 'verification' => 'verified']);
        Sanctum::actingAs($otherOwner);
        $this->postJson('/api/branches/managers', $this->payload(['email' => 'other@example.com']))->assertCreated();

        $emails = collect($this->getJson('/api/branches/managers')->assertOk()->json())->pluck('email');
        $this->assertEquals(['other@example.com'], $emails->all());
    }

    public function test_owner_cannot_assign_a_manager_created_by_another_owner(): void
    {
        $otherOwner = User::factory()->create(['role' => 'business_owner', 'verification' => 'verified']);
        Sanctum::actingAs($otherOwner);
        $foreignManagerId = $this->postJson('/api/branches/managers', $this->payload())->json('id');

        Sanctum::actingAs($this->owner);
        $branch = Branch::create(['owner_id' => $this->owner->id, 'name' => 'Mine']);

        $this->patchJson("/api/branches/{$branch->id}", ['manager_id' => $foreignManagerId])
            ->assertStatus(422)
            ->assertJsonValidationErrors('manager_id');
    }

    public function test_only_verified_business_owners_can_create_managers(): void
    {
        Sanctum::actingAs(User::where('email', 'manager@cropdirect.ph')->firstOrFail());
        $this->postJson('/api/branches/managers', $this->payload())->assertForbidden();

        $pending = User::factory()->create(['role' => 'business_owner', 'verification' => 'pending']);
        Sanctum::actingAs($pending);
        $this->postJson('/api/branches/managers', $this->payload())->assertForbidden();
    }

    public function test_email_must_be_unique(): void
    {
        Sanctum::actingAs($this->owner);
        $this->postJson('/api/branches/managers', $this->payload(['email' => 'manager@cropdirect.ph']))
            ->assertStatus(422)
            ->assertJsonValidationErrors('email');
    }
}
