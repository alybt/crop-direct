<?php

namespace Tests\Feature;

use App\Models\Branch;
use App\Models\FarmBusiness;
use App\Models\User;
use Database\Seeders\DatabaseSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class BranchBusinessAssociationTest extends TestCase
{
    use RefreshDatabase;

    public function test_existing_unassigned_branches_are_backfilled(): void
    {
        $this->seed(DatabaseSeeder::class);
        $owner = User::where('email', 'owner@cropdirect.ph')->firstOrFail();
        $business = FarmBusiness::create(['owner_user_id' => $owner->id, 'business_name' => $owner->company_name]);
        $branch = Branch::create([
            'owner_id' => $owner->id,
            'name' => 'Legacy Branch',
        ]);

        $migration = require database_path('migrations/2026_12_04_000007_link_unassigned_branches_to_businesses.php');
        $migration->up();

        $this->assertSame($business->id, $branch->fresh()->farm_business_id);
    }

    public function test_new_branch_is_attached_to_the_owners_business(): void
    {
        $this->seed(DatabaseSeeder::class);
        $owner = User::where('email', 'owner@cropdirect.ph')->firstOrFail();
        $business = FarmBusiness::create(['owner_user_id' => $owner->id, 'business_name' => $owner->company_name]);

        Sanctum::actingAs($owner);

        $response = $this->postJson('/api/branches', ['name' => 'Lelouch Mango Branch'])
            ->assertCreated();

        $this->assertSame($business->id, $response->json('farm_business_id'));
        $this->assertDatabaseHas('branches', [
            'name' => 'Lelouch Mango Branch',
            'owner_id' => $owner->id,
            'farm_business_id' => $business->id,
        ]);
    }
}
