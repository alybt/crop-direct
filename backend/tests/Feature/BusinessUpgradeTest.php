<?php

namespace Tests\Feature;

use App\Models\Crop;
use App\Models\Cycle;
use App\Models\Stock;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Laravel\Sanctum\Sanctum;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\TestCase;

class BusinessUpgradeTest extends TestCase
{
    use RefreshDatabase;

    public static function reviewRoles(): array
    {
        return [['admin'], ['assistant']];
    }

    #[DataProvider('reviewRoles')]
    public function test_staff_can_approve_farmer_upgrade_without_granting_selling_permission(string $role): void
    {
        Storage::fake('local');
        $farmer = $this->verifiedAccount('farmer');
        $reviewer = $this->verifiedAccount($role);

        Sanctum::actingAs($farmer);
        $this->postJson('/api/documents', [
            'document_type' => 'Farm certification',
            'document_category' => 'alternative_proof',
            'file' => UploadedFile::fake()->create('proof.pdf', 10, 'application/pdf'),
        ])->assertCreated();
        $this->postJson('/api/business-upgrade', [
            'company_name' => 'Harvest Farm Group',
            'unregistered_group' => true,
        ])->assertCreated();

        $reviewUrl = "/api/account-verifications/{$farmer->id}";
        $decision = ['status' => 'approved', 'review_type' => 'business_upgrade'];
        $this->patchJson($reviewUrl, $decision)->assertForbidden();

        Sanctum::actingAs($reviewer);
        $this->patchJson($reviewUrl, $decision)->assertOk()
            ->assertJsonPath('user.role', 'business_owner')
            ->assertJsonPath('user.verification', 'verified')
            ->assertJsonPath('user.seller_status', 'not_applied');

        $branch = $farmer->ownedBranches()->sole();
        $this->assertSame($farmer->id, $branch->farmBusiness->owner_user_id);
        $this->assertNull($branch->manager_id);
        $this->assertFalse((bool) $branch->manager_can_sell);
        $this->assertFalse($farmer->fresh()->sellerApproved());

        $cycle = Cycle::create([
            'farmer_id' => $farmer->id,
            'crop_id' => Crop::create(['crop_name' => 'Mango'])->id,
            'branch_id' => $branch->id,
        ]);
        $stock = Stock::create([
            'cycle_id' => $cycle->id,
            'quantity_harvested_kg' => 20,
            'quantity_remaining_kg' => 20,
        ]);
        Sanctum::actingAs($farmer->fresh());
        $this->getJson("/api/branches/{$branch->id}")->assertOk();
        $this->postJson('/api/listings', [
            'stock_id' => $stock->id,
            'quantity_kg' => 5,
            'asking_price_per_kg' => 45,
        ])->assertForbidden();
        $this->assertDatabaseCount('listings', 0);
    }

    private function verifiedAccount(string $role): User
    {
        return User::create([
            'first_name' => ucfirst($role),
            'last_name' => 'Test',
            'email' => "{$role}@example.test",
            'password' => 'test-password',
            'role' => $role,
            'verification' => 'verified',
        ]);
    }
}
