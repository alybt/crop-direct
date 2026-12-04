<?php

namespace Tests\Feature;

use App\Models\Branch;
use App\Models\Crop;
use App\Models\Cycle;
use App\Models\FarmBusiness;
use App\Models\Stock;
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

    public function test_owner_creates_a_manager_account_without_platform_seller_approval(): void
    {
        Sanctum::actingAs($this->owner);

        $response = $this->postJson('/api/branches/managers', $this->payload())->assertCreated();

        $manager = User::where('email', 'ana.manager@example.com')->firstOrFail();
        $this->assertSame('manager', $manager->role);
        $this->assertSame('verified', $manager->verification);
        $this->assertSame($this->owner->id, (int) $manager->created_by_owner_id);
        $this->assertSame($this->owner->company_name, $manager->company_name);
        $this->assertFalse($manager->sellerApproved());
        $this->assertSame('not_applied', $response->json('seller_status'));
    }

    public function test_owner_can_then_assign_the_new_manager_to_a_branch(): void
    {
        Sanctum::actingAs($this->owner);
        $managerId = $this->postJson('/api/branches/managers', $this->payload())->json('id');

        $business = FarmBusiness::create(['owner_user_id' => $this->owner->id, 'business_name' => $this->owner->company_name]);
        $branch = Branch::create([
            'farm_business_id' => $business->id, 'owner_id' => $this->owner->id, 'name' => 'New Branch',
        ]);

        $this->patchJson("/api/branches/{$branch->id}", ['manager_id' => $managerId])->assertOk();
        $this->assertSame($managerId, $branch->fresh()->manager_id);
        Sanctum::actingAs(User::findOrFail($managerId));
        $this->getJson('/api/cycles?branch_id='.$branch->id)->assertOk();
        $this->assertFalse(User::findOrFail($managerId)->sellerApproved());
    }

    public function test_manager_needs_platform_approval_and_owner_permission_to_publish(): void
    {
        Sanctum::actingAs($this->owner);
        $managerId = $this->postJson('/api/branches/managers', $this->payload())->assertCreated()->json('id');
        $branchId = $this->postJson('/api/branches', ['name' => 'Sales branch', 'manager_id' => $managerId])
            ->assertCreated()->json('id');
        $cycle = Cycle::create([
            'branch_id' => $branchId, 'farmer_id' => $managerId,
            'crop_id' => Crop::create(['crop_name' => 'Test Mango'])->id,
        ]);
        $stock = Stock::create(['cycle_id' => $cycle->id, 'quantity_harvested_kg' => 20, 'quantity_remaining_kg' => 20]);
        $listing = ['stock_id' => $stock->id, 'quantity_kg' => 5, 'asking_price_per_kg' => 50];

        Sanctum::actingAs(User::findOrFail($managerId));
        $this->postJson('/api/seller-application')->assertCreated();
        $this->postJson('/api/listings', $listing)->assertForbidden();

        Sanctum::actingAs($this->owner);
        $this->patchJson("/api/branches/{$branchId}/manager-assignment", ['can_sell' => true])->assertNoContent();
        Sanctum::actingAs(User::findOrFail($managerId));
        $this->postJson('/api/listings', $listing)->assertForbidden();

        Sanctum::actingAs(User::where('role', 'admin')->firstOrFail());
        $this->patchJson("/api/seller-applications/{$managerId}", ['status' => 'approved'])->assertOk();
        Sanctum::actingAs($this->owner);
        $this->patchJson("/api/branches/{$branchId}/manager-assignment", ['can_sell' => false])->assertNoContent();
        Sanctum::actingAs(User::findOrFail($managerId));
        $this->postJson('/api/listings', $listing)->assertForbidden();

        Sanctum::actingAs($this->owner);
        $this->patchJson("/api/branches/{$branchId}/manager-assignment", ['can_sell' => true])->assertNoContent();
        Sanctum::actingAs(User::findOrFail($managerId));
        $this->postJson('/api/listings', $listing)->assertCreated();
    }

    public function test_replacing_a_manager_does_not_transfer_the_previous_selling_permission(): void
    {
        Sanctum::actingAs($this->owner);
        $first = $this->postJson('/api/branches/managers', $this->payload())->assertCreated()->json('id');
        $second = $this->postJson('/api/branches/managers', $this->payload(['email' => 'replacement@example.test']))
            ->assertCreated()->json('id');
        $branch = $this->postJson('/api/branches', ['name' => 'Replacement branch', 'manager_id' => $first])
            ->assertCreated()->json('id');

        $this->patchJson("/api/branches/{$branch}/manager-assignment", ['can_sell' => true])->assertNoContent();
        $this->patchJson("/api/branches/{$branch}", ['manager_id' => $second])
            ->assertOk()->assertJsonPath('manager_id', $second);
        $this->assertFalse((bool) Branch::findOrFail($branch)->manager_can_sell);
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
