<?php

namespace Tests\Feature;

use App\Models\Branch;
use App\Models\FarmBusiness;
use App\Models\Crop;
use App\Models\Cycle;
use App\Models\Listing;
use App\Models\Offer;
use App\Models\Stock;
use App\Models\User;
use App\Services\ListingCompositionService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Auth;
use Tests\TestCase;

class ListingCompositionTest extends TestCase
{
    use RefreshDatabase;

    public function test_manager_can_publish_mixed_lots_with_allocated_puhunan(): void
    {
        [$manager, $crop] = $this->createManagerAndCrop();
        $firstStock = $this->createStock($manager, $crop, 100, 'Good');
        $secondStock = $this->createStock($manager, $crop, 60, 'LO');

        $response = $this->actingAs($manager, 'sanctum')->postJson('/api/listings', [
            'components' => [
                ['stock_id' => $firstStock->id, 'quantity_kg' => 25, 'puhunan_per_kg' => 12.5],
                ['stock_id' => $secondStock->id, 'quantity_kg' => 15, 'puhunan_per_kg' => 8],
            ],
            'asking_price_per_kg' => 50,
            'is_transportation_avail' => true,
        ]);

        $response->assertCreated()
            ->assertJsonPath('quantity_kg', '40.00')
            ->assertJsonCount(2, 'components');
        $this->assertSame(12.5, (float) $response->json('components.0.puhunan_per_kg'));
        $this->assertSame(75.0, (float) $firstStock->fresh()->quantity_remaining_kg);
        $this->assertSame(45.0, (float) $secondStock->fresh()->quantity_remaining_kg);

        $buyer = $this->createUser('buyer');
        $this->actingAs($buyer, 'sanctum')
            ->getJson('/api/listings/'.$response->json('id'))
            ->assertOk()
            ->assertJsonMissingPath('components.0.puhunan_per_kg');
    }

    public function test_legacy_seller_cannot_publish_single_or_mixed_stock(): void
    {
        $manager = $this->createUser('manager');
        $manager->sellerApplication()->create(['status' => 'approved']);
        $crop = Crop::create(['crop_name' => 'Mango']);
        $stock = $this->createStock($manager, $crop, 100, 'Good');

        $this->actingAs($manager, 'sanctum');
        $this->postJson('/api/listings', [
            'stock_id' => $stock->id,
            'quantity_kg' => 25,
            'asking_price_per_kg' => 50,
        ])->assertForbidden();
        $this->postJson('/api/listings', [
            'components' => [['stock_id' => $stock->id, 'quantity_kg' => 25, 'puhunan_per_kg' => 10]],
            'asking_price_per_kg' => 50,
        ])->assertForbidden();

        $this->assertDatabaseCount('listings', 0);
        $this->assertSame(100.0, (float) $stock->fresh()->quantity_remaining_kg);

        $historicalListing = Listing::create(['stock_id' => $stock->id, 'quantity_kg' => 20, 'status' => 'paused']);
        $this->patchJson('/api/listings/'.$historicalListing->id, ['status' => 'available'])->assertForbidden();
        $historicalListing->update(['status' => 'available']);
        $offer = Offer::create([
            'listing_id' => $historicalListing->id, 'buyer_id' => $this->createUser('buyer')->id,
            'offered_price_per_kg' => 50, 'status' => 'pending',
        ]);
        $this->postJson('/api/deals', ['offer_id' => $offer->id])->assertForbidden();
        $this->assertDatabaseCount('deals', 0);
    }

    public function test_mixed_listing_cannot_reserve_stock_from_another_branch(): void
    {
        [$manager, $crop] = $this->createManagerAndCrop();
        [$otherManager] = $this->createManagerAndCrop();
        $first = $this->createStock($manager, $crop, 100, 'Good');
        $other = $this->createStock($otherManager, $crop, 60, 'Good');

        $this->actingAs($manager, 'sanctum')->postJson('/api/listings', [
            'components' => [
                ['stock_id' => $first->id, 'quantity_kg' => 25, 'puhunan_per_kg' => 10],
                ['stock_id' => $other->id, 'quantity_kg' => 15, 'puhunan_per_kg' => 10],
            ],
            'asking_price_per_kg' => 50,
        ])->assertNotFound();

        $this->assertDatabaseCount('listings', 0);
        $this->assertSame(100.0, (float) $first->fresh()->quantity_remaining_kg);
        $this->assertSame(60.0, (float) $other->fresh()->quantity_remaining_kg);
    }

    public function test_mixed_listing_rejects_a_different_crop_without_reserving_stock(): void
    {
        [$manager, $crop] = $this->createManagerAndCrop();
        $otherCrop = Crop::create(['crop_name' => 'Papaya']);
        $firstStock = $this->createStock($manager, $crop, 100, 'Good');
        $otherStock = $this->createStock($manager, $otherCrop, 60, 'LO');

        $this->actingAs($manager, 'sanctum')
            ->postJson('/api/listings', [
                'components' => [
                    ['stock_id' => $firstStock->id, 'quantity_kg' => 25, 'puhunan_per_kg' => 12.5],
                    ['stock_id' => $otherStock->id, 'quantity_kg' => 15, 'puhunan_per_kg' => 8],
                ],
                'asking_price_per_kg' => 50,
            ])
            ->assertUnprocessable()
            ->assertJsonValidationErrors('components');

        $this->assertSame(100.0, (float) $firstStock->fresh()->quantity_remaining_kg);
        $this->assertSame(60.0, (float) $otherStock->fresh()->quantity_remaining_kg);
        $this->assertDatabaseCount('listings', 0);
    }

    public function test_cancelling_a_mixed_listing_restores_each_source_only_once(): void
    {
        [$manager, $crop] = $this->createManagerAndCrop();
        $firstStock = $this->createStock($manager, $crop, 100, 'Good');
        $secondStock = $this->createStock($manager, $crop, 60, 'LO');

        $listingId = $this->actingAs($manager, 'sanctum')
            ->postJson('/api/listings', [
                'components' => [
                    ['stock_id' => $firstStock->id, 'quantity_kg' => 25, 'puhunan_per_kg' => 12.5],
                    ['stock_id' => $secondStock->id, 'quantity_kg' => 15, 'puhunan_per_kg' => 8],
                ],
                'asking_price_per_kg' => 50,
            ])
            ->assertCreated()
            ->json('id');

        $this->patchJson('/api/listings/'.$listingId, ['status' => 'cancelled'])
            ->assertOk()
            ->assertJsonPath('status', 'cancelled');

        $this->patchJson('/api/listings/'.$listingId, ['status' => 'cancelled'])->assertOk();

        $this->assertSame(100.0, (float) $firstStock->fresh()->quantity_remaining_kg);
        $this->assertSame(60.0, (float) $secondStock->fresh()->quantity_remaining_kg);
    }

    public function test_public_listing_reads_expose_cost_only_to_the_owner_token(): void
    {
        [$manager, $crop] = $this->createManagerAndCrop();
        $stock = $this->createStock($manager, $crop, 100, 'Good');
        $listing = app(ListingCompositionService::class)->create(
            (int) $manager->id,
            [[
                'stock_id' => $stock->id,
                'quantity_kg' => 20,
                'puhunan_per_kg' => 12.5,
            ]],
            ['asking_price_per_kg' => 50],
        );
        $managerToken = $manager->createToken('listing-test')->plainTextToken;
        $buyerToken = $this->createUser('buyer')->createToken('listing-test')->plainTextToken;

        $this->withToken($managerToken)
            ->getJson('/api/listings/'.$listing->id)
            ->assertOk()
            ->assertJsonPath('components.0.puhunan_per_kg', '12.50');

        Auth::forgetGuards();
        $this->withToken($buyerToken)
            ->getJson('/api/listings/'.$listing->id)
            ->assertOk()
            ->assertJsonMissingPath('components.0.puhunan_per_kg');
    }

    public function test_deleting_an_open_listing_returns_reserved_stock(): void
    {
        [$manager, $crop] = $this->createManagerAndCrop();
        $stock = $this->createStock($manager, $crop, 100, 'Good');

        $listingId = $this->actingAs($manager, 'sanctum')
            ->postJson('/api/listings', [
                'stock_id' => $stock->id,
                'quantity_kg' => 20,
                'puhunan_per_kg' => 10,
                'asking_price_per_kg' => 50,
            ])
            ->assertCreated()
            ->json('id');

        $this->deleteJson('/api/listings/'.$listingId)->assertNoContent();

        $this->assertSame(100.0, (float) $stock->fresh()->quantity_remaining_kg);
        $this->assertDatabaseMissing('listings', ['id' => $listingId]);
    }

    public function test_cancelling_a_legacy_listing_without_component_records_does_not_inflate_stock(): void
    {
        [$manager, $crop] = $this->createManagerAndCrop();
        $stock = $this->createStock($manager, $crop, 100, 'Good');
        $listing = Listing::create([
            'stock_id' => $stock->id,
            'quantity_kg' => 20,
            'asking_price_per_kg' => 50,
            'status' => 'available',
        ]);

        $this->actingAs($manager, 'sanctum')
            ->patchJson('/api/listings/'.$listing->id, ['status' => 'cancelled'])
            ->assertOk();

        $this->assertSame(100.0, (float) $stock->fresh()->quantity_remaining_kg);
    }

    public function test_listing_cannot_be_cancelled_while_an_accepted_offer_has_an_ongoing_deal(): void
    {
        [$manager, $crop] = $this->createManagerAndCrop();
        $stock = $this->createStock($manager, $crop, 100, 'Good');
        $listingId = $this->actingAs($manager, 'sanctum')
            ->postJson('/api/listings', [
                'stock_id' => $stock->id,
                'quantity_kg' => 20,
                'puhunan_per_kg' => 10,
                'asking_price_per_kg' => 50,
            ])
            ->assertCreated()
            ->json('id');
        $buyer = $this->createUser('buyer');
        $offer = Offer::create([
            'buyer_id' => $buyer->id,
            'listing_id' => $listingId,
            'offered_price_per_kg' => 55,
            'status' => 'accepted',
        ]);
        $offer->deals()->create(['status' => 'confirmed']);

        $this->patchJson('/api/listings/'.$listingId, ['status' => 'cancelled'])
            ->assertUnprocessable()
            ->assertJsonValidationErrors('status');

        $this->assertSame(80.0, (float) $stock->fresh()->quantity_remaining_kg);
        $this->assertSame('available', Listing::findOrFail($listingId)->status);
    }

    private function createManagerAndCrop(): array
    {
        $manager = $this->createUser('manager');
        $manager->sellerApplication()->create(['status' => 'approved']);
        $owner = $this->createUser('business_owner');
        $business = FarmBusiness::create(['owner_user_id' => $owner->id, 'business_name' => 'Fixture Farm']);
        Branch::create([
            'farm_business_id' => $business->id, 'owner_id' => $owner->id,
            'manager_id' => $manager->id, 'name' => 'Fixture Branch',
        ])->forceFill(['manager_can_sell' => true])->save();
        $crop = Crop::create(['crop_name' => 'Mango']);

        return [$manager, $crop];
    }

    private function createUser(string $role): User
    {
        static $userNumber = 0;
        $userNumber++;

        return User::create([
            'first_name' => ucfirst($role),
            'last_name' => 'Test',
            'email' => "{$role}{$userNumber}@example.test",
            'password' => 'password',
            'role' => $role,
            'verification' => 'verified',
        ]);
    }

    private function createStock(User $manager, Crop $crop, float $quantity, string $grade): Stock
    {
        $cycle = Cycle::create([
            'crop_id' => $crop->id,
            'farmer_id' => $manager->id,
            'branch_id' => $manager->managedBranches()->value('id'),
            'total_puhunan' => 1000,
        ]);

        return Stock::create([
            'cycle_id' => $cycle->id,
            'quantity_harvested_kg' => $quantity,
            'quantity_remaining_kg' => $quantity,
            'quality_grade' => $grade,
        ]);
    }
}
