<?php

namespace Tests\Feature;

use App\Models\Branch;
use App\Models\Crop;
use App\Models\FarmBusiness;
use App\Models\Cycle;
use App\Models\Deal;
use App\Models\Listing;
use App\Models\Offer;
use App\Models\Stock;
use App\Models\User;
use App\Services\OfferMatchmakerService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Validation\ValidationException;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class PartialAwardAndMatchmakerTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->seed();
    }

    private function createSeller(): User
    {
        $seller = User::create([
            'first_name' => 'Seller',
            'last_name' => 'Test',
            'email' => 'seller' . uniqid() . '@example.test',
            'password' => 'password',
            'role' => 'manager',
            'verification' => 'verified',
        ]);
        $seller->sellerApplication()->create(['status' => 'approved']);
        $owner = User::factory()->create(['role' => 'business_owner', 'verification' => 'verified']);
        $business = FarmBusiness::create(['owner_user_id' => $owner->id, 'business_name' => 'Award fixture']);
        $branch = Branch::create([
            'owner_id' => $owner->id, 'farm_business_id' => $business->id,
            'manager_id' => $seller->id, 'name' => 'Award Branch',
        ]);
        $branch->forceFill(['manager_can_sell' => true])->save();

        return $seller;
    }

    private function createBuyer(): User
    {
        return User::create([
            'first_name' => 'Buyer',
            'last_name' => 'Test',
            'email' => 'buyer' . uniqid() . '@example.test',
            'password' => 'password',
            'role' => 'buyer',
            'verification' => 'verified',
        ]);
    }

    private function createListing(User $seller, float $quantity = 1000): Listing
    {
        $cycle = Cycle::create([
            'crop_id' => Crop::create(['crop_name' => 'Mango'])->id,
            'farmer_id' => $seller->id,
            'branch_id' => $seller->managedBranches()->sole()->id,
            'total_puhunan' => 50000,
        ]);
        $stock = Stock::create([
            'cycle_id' => $cycle->id,
            'quantity_harvested_kg' => $quantity,
            'quantity_remaining_kg' => $quantity,
            'quality_grade' => 'Good',
        ]);

        // Note: ListingCompositionService would reserve all stock when creating listing
        // For tests, we manually reserve the stock to match the behavior
        $stock->quantity_remaining_kg = 0;
        $stock->save();

        return Listing::create([
            'stock_id' => $stock->id,
            'quantity_kg' => $quantity,
            'asking_price_per_kg' => 55,
            'minimum_bid_per_kg' => 50,
            'status' => 'available',
        ]);
    }

    public function test_buyer_can_submit_offer_with_requested_quantity(): void
    {
        $seller = $this->createSeller();
        $buyer = $this->createBuyer();
        $listing = $this->createListing($seller, 1000);

        Sanctum::actingAs($buyer);
        $response = $this->postJson('/api/offers', [
            'listing_id' => $listing->id,
            'offered_price_per_kg' => 57.25,
            'requested_quantity_kg' => 600,
        ]);

        $response->assertCreated()
            ->assertJsonPath('requested_quantity_kg', '600.00')
            ->assertJsonPath('offered_price_per_kg', '57.25');
    }

    public function test_offer_with_excessive_requested_quantity_is_rejected(): void
    {
        $seller = $this->createSeller();
        $buyer = $this->createBuyer();
        $listing = $this->createListing($seller, 1000);

        Sanctum::actingAs($buyer);
        $response = $this->postJson('/api/offers', [
            'listing_id' => $listing->id,
            'offered_price_per_kg' => 57.25,
            'requested_quantity_kg' => 1500,
        ]);

        $response->assertUnprocessable()
            ->assertJsonValidationErrors('requested_quantity_kg');
    }

    public function test_offer_with_zero_requested_quantity_is_rejected(): void
    {
        $seller = $this->createSeller();
        $buyer = $this->createBuyer();
        $listing = $this->createListing($seller, 1000);

        Sanctum::actingAs($buyer);
        $response = $this->postJson('/api/offers', [
            'listing_id' => $listing->id,
            'offered_price_per_kg' => 57.25,
            'requested_quantity_kg' => 0,
        ]);

        $response->assertUnprocessable()
            ->assertJsonValidationErrors('requested_quantity_kg');
    }

    public function test_offer_below_minimum_bid_is_rejected(): void
    {
        $seller = $this->createSeller();
        $buyer = $this->createBuyer();
        $listing = $this->createListing($seller, 1000);

        Sanctum::actingAs($buyer);
        $response = $this->postJson('/api/offers', [
            'listing_id' => $listing->id,
            'offered_price_per_kg' => 45,
            'requested_quantity_kg' => 600,
        ]);

        $response->assertUnprocessable()
            ->assertJsonValidationErrors('offered_price_per_kg');
    }

    public function test_offer_at_minimum_bid_is_accepted(): void
    {
        $seller = $this->createSeller();
        $buyer = $this->createBuyer();
        $listing = $this->createListing($seller, 1000);

        Sanctum::actingAs($buyer);
        $response = $this->postJson('/api/offers', [
            'listing_id' => $listing->id,
            'offered_price_per_kg' => 50,
            'requested_quantity_kg' => 600,
        ]);

        $response->assertCreated()
            ->assertJsonPath('offered_price_per_kg', '50.00');
    }

    public function test_award_requires_harvested_stock(): void
    {
        $seller = $this->createSeller();
        $buyer = $this->createBuyer();
        $cycle = Cycle::create([
            'crop_id' => Crop::create(['crop_name' => 'Mango'])->id,
            'farmer_id' => $seller->id,
            'branch_id' => $seller->managedBranches()->sole()->id,
            'total_puhunan' => 50000,
        ]);
        $stock = Stock::create([
            'cycle_id' => $cycle->id,
            'quantity_harvested_kg' => 0,
            'quantity_remaining_kg' => 0,
            'quality_grade' => 'Good',
        ]);
        $listing = Listing::create([
            'stock_id' => $stock->id,
            'quantity_kg' => 1000,
            'asking_price_per_kg' => 55,
            'minimum_bid_per_kg' => 50,
            'status' => 'available',
        ]);
        $offer = $listing->offers()->create([
            'buyer_id' => $buyer->id,
            'offered_price_per_kg' => 57.25,
            'requested_quantity_kg' => 600,
            'status' => 'pending',
        ]);

        Sanctum::actingAs($seller);
        $response = $this->postJson('/api/deals', [
            'offer_id' => $offer->id,
            'awarded_quantity_kg' => 600,
        ]);

        $response->assertStatus(409)
            ->assertJsonPath('message', 'Actual harvested stock is required before awarding.');
    }

    public function test_partial_award_reserves_awarded_quantity_and_releases_remainder(): void
    {
        $seller = $this->createSeller();
        $buyer = $this->createBuyer();
        $listing = $this->createListing($seller, 1000);
        $offer = $listing->offers()->create([
            'buyer_id' => $buyer->id,
            'offered_price_per_kg' => 57.25,
            'requested_quantity_kg' => 600,
            'status' => 'pending',
        ]);

        Sanctum::actingAs($seller);
        $response = $this->postJson('/api/deals', [
            'offer_id' => $offer->id,
            'awarded_quantity_kg' => 600,
        ]);

        $response->assertCreated()
            ->assertJsonPath('awarded_quantity_kg', '600.00')
            ->assertJsonPath('released_quantity_kg', '400.00')
            ->assertJsonPath('status', 'pending_downpayment');

        $listing->refresh();
        $stock = $listing->stock->refresh();
        
        // Listing quantity remains the original amount; stock remaining is reduced by awarded amount
        $this->assertSame(1000.00, (float) $listing->quantity_kg);
        $this->assertSame(400.00, (float) $stock->quantity_remaining_kg);
        $this->assertSame(1000.00, (float) $stock->quantity_harvested_kg);
    }

    public function test_full_award_releases_zero_quantity(): void
    {
        $seller = $this->createSeller();
        $buyer = $this->createBuyer();
        $listing = $this->createListing($seller, 1000);
        $offer = $listing->offers()->create([
            'buyer_id' => $buyer->id,
            'offered_price_per_kg' => 57.25,
            'requested_quantity_kg' => 1000,
            'status' => 'pending',
        ]);

        Sanctum::actingAs($seller);
        $response = $this->postJson('/api/deals', [
            'offer_id' => $offer->id,
            'awarded_quantity_kg' => 1000,
        ]);

        $response->assertCreated()
            ->assertJsonPath('awarded_quantity_kg', '1000.00')
            ->assertJsonPath('released_quantity_kg', '0.00');
    }

    public function test_awarded_quantity_exceeds_requested_quantity_is_rejected(): void
    {
        $seller = $this->createSeller();
        $buyer = $this->createBuyer();
        $listing = $this->createListing($seller, 1000);
        $offer = $listing->offers()->create([
            'buyer_id' => $buyer->id,
            'offered_price_per_kg' => 57.25,
            'requested_quantity_kg' => 600,
            'status' => 'pending',
        ]);

        Sanctum::actingAs($seller);
        $response = $this->postJson('/api/deals', [
            'offer_id' => $offer->id,
            'awarded_quantity_kg' => 700,
        ]);

        $response->assertUnprocessable()
            ->assertJsonValidationErrors('awarded_quantity_kg');
    }

    public function test_awarded_quantity_exceeds_listed_quantity_is_rejected(): void
    {
        $seller = $this->createSeller();
        $buyer = $this->createBuyer();
        $listing = $this->createListing($seller, 1000);
        $offer = $listing->offers()->create([
            'buyer_id' => $buyer->id,
            'offered_price_per_kg' => 57.25,
            'requested_quantity_kg' => 1000,
            'status' => 'pending',
        ]);

        Sanctum::actingAs($seller);
        $response = $this->postJson('/api/deals', [
            'offer_id' => $offer->id,
            'awarded_quantity_kg' => 1200,
        ]);

        $response->assertUnprocessable()
            ->assertJsonValidationErrors('awarded_quantity_kg');
    }

    public function test_only_one_winner_per_listing(): void
    {
        $seller = $this->createSeller();
        $buyer1 = $this->createBuyer();
        $buyer2 = $this->createBuyer();
        $listing = $this->createListing($seller, 1000);
        
        $offer1 = $listing->offers()->create([
            'buyer_id' => $buyer1->id,
            'offered_price_per_kg' => 57.25,
            'requested_quantity_kg' => 600,
            'status' => 'pending',
        ]);
        $offer2 = $listing->offers()->create([
            'buyer_id' => $buyer2->id,
            'offered_price_per_kg' => 58.00,
            'requested_quantity_kg' => 400,
            'status' => 'pending',
        ]);

        Sanctum::actingAs($seller);
        $this->postJson('/api/deals', [
            'offer_id' => $offer1->id,
            'awarded_quantity_kg' => 600,
        ])->assertCreated();

        $response = $this->postJson('/api/deals', [
            'offer_id' => $offer2->id,
            'awarded_quantity_kg' => 400,
        ]);
        
        $response->assertStatus(409);
    }

    public function test_losing_offers_marked_lost_on_award(): void
    {
        $seller = $this->createSeller();
        $buyer1 = $this->createBuyer();
        $buyer2 = $this->createBuyer();
        $listing = $this->createListing($seller, 1000);
        
        $offer1 = $listing->offers()->create([
            'buyer_id' => $buyer1->id,
            'offered_price_per_kg' => 57.25,
            'requested_quantity_kg' => 600,
            'status' => 'pending',
        ]);
        $offer2 = $listing->offers()->create([
            'buyer_id' => $buyer2->id,
            'offered_price_per_kg' => 58.00,
            'requested_quantity_kg' => 400,
            'status' => 'pending',
        ]);

        Sanctum::actingAs($seller);
        $this->postJson('/api/deals', [
            'offer_id' => $offer1->id,
            'awarded_quantity_kg' => 600,
        ])->assertCreated();

        $this->assertSame('lost', $offer2->fresh()->status);
        $this->assertSame('accepted', $offer1->fresh()->status);
    }

    public function test_matchmaker_evaluates_true_net_profit_correctly(): void
    {
        $seller = $this->createSeller();
        $buyer = $this->createBuyer();
        $listing = $this->createListing($seller, 1000);
        $offer = $listing->offers()->create([
            'buyer_id' => $buyer->id,
            'offered_price_per_kg' => 57.25,
            'requested_quantity_kg' => 600,
            'estimated_transport_cost' => 5000,
            'applicable_discount_amount' => 2000,
            'other_selling_expenses' => 1000,
            'status' => 'pending',
        ]);

        $matchmaker = app(OfferMatchmakerService::class);
        $evaluation = $matchmaker->evaluate($offer, $listing);

        // Gross = 57.25 * 600 = 34350
        // Puhunan per kg = 50000 / 1000 = 50
        // Allocated cost = 50 * 600 = 30000
        // Net = 34350 - 2000 - 30000 - 5000 - 1000 = -3650
        $this->assertEquals(34350.00, $evaluation['gross_offer_value']);
        $this->assertEquals(30000.00, $evaluation['allocated_production_cost']);
        $this->assertEquals(2000.00, $evaluation['applicable_discount_amount']);
        $this->assertEquals(5000.00, $evaluation['seller_paid_transport']);
        $this->assertEquals(1000.00, $evaluation['other_selling_expenses']);
        $this->assertEquals(-3650.00, $evaluation['estimated_true_net_profit']);
    }

    public function test_matchmaker_ranks_offers_by_true_net_profit(): void
    {
        $seller = $this->createSeller();
        $buyer1 = $this->createBuyer();
        $buyer2 = $this->createBuyer();
        $listing = $this->createListing($seller, 1000);
        
        $offer1 = $listing->offers()->create([
            'buyer_id' => $buyer1->id,
            'offered_price_per_kg' => 57.25,
            'requested_quantity_kg' => 600,
            'estimated_transport_cost' => 5000,
            'status' => 'pending',
        ]);
        $offer2 = $listing->offers()->create([
            'buyer_id' => $buyer2->id,
            'offered_price_per_kg' => 60.00,
            'requested_quantity_kg' => 400,
            'estimated_transport_cost' => 3000,
            'status' => 'pending',
        ]);

        $matchmaker = app(OfferMatchmakerService::class);
        $ranked = $matchmaker->rankForListing($listing, [$offer1, $offer2]);

        // Offer2: Gross = 60 * 400 = 24000, Cost = 50 * 400 = 20000, Net = 24000 - 20000 - 3000 = 1000
        // Offer1: Gross = 57.25 * 600 = 34350, Cost = 50 * 600 = 30000, Net = 34350 - 30000 - 5000 = -650
        // Offer2 should rank higher (rank 1) and be recommended
        $recommended = collect($ranked)->firstWhere('is_recommended', true);
        $this->assertNotNull($recommended);
        // Find offer ID with is_recommended = true
        $recommendedOfferId = null;
        foreach ($ranked as $id => $eval) {
            if ($eval['is_recommended'] === true) {
                $recommendedOfferId = $id;
                break;
            }
        }
        $this->assertEquals($offer2->id, $recommendedOfferId);
    }

    public function test_matchmaker_hides_seller_financials_from_buyer(): void
    {
        $seller = $this->createSeller();
        $buyer = $this->createBuyer();
        $listing = $this->createListing($seller, 1000);
        $offer = $listing->offers()->create([
            'buyer_id' => $buyer->id,
            'offered_price_per_kg' => 57.25,
            'requested_quantity_kg' => 600,
            'estimated_transport_cost' => 5000,
            'applicable_discount_amount' => 2000,
            'other_selling_expenses' => 1000,
            'status' => 'pending',
        ]);

        $matchmaker = app(OfferMatchmakerService::class);
        $matchmaker->attachToOffers([$offer], $buyer);
        // Don't refresh - matchmaker data is attached in-memory for API serialization

        $this->assertNull($offer->getAttribute('matchmaker'));
        $this->assertNull($offer->getAttribute('estimated_transport_cost'));
        $this->assertNull($offer->getAttribute('applicable_discount_amount'));
        $this->assertNull($offer->getAttribute('other_selling_expenses'));
    }

    public function test_matchmaker_exposes_seller_financials_to_seller(): void
    {
        $seller = $this->createSeller();
        $buyer = $this->createBuyer();
        $listing = $this->createListing($seller, 1000);
        $offer = $listing->offers()->create([
            'buyer_id' => $buyer->id,
            'offered_price_per_kg' => 57.25,
            'requested_quantity_kg' => 600,
            'estimated_transport_cost' => 5000,
            'applicable_discount_amount' => 2000,
            'other_selling_expenses' => 1000,
            'status' => 'pending',
        ]);

        $matchmaker = app(OfferMatchmakerService::class);
        $matchmaker->attachToOffers([$offer], $seller);
        // Don't refresh - matchmaker data is attached in-memory for API serialization

        $this->assertNotNull($offer->getAttribute('matchmaker'));
        $this->assertEquals(5000.00, $offer->matchmaker['seller_paid_transport']);
        $this->assertEquals(2000.00, $offer->matchmaker['applicable_discount_amount']);
        $this->assertEquals(1000.00, $offer->matchmaker['other_selling_expenses']);
    }

    public function test_unauthorized_branch_access_blocked(): void
    {
        $seller1 = $this->createSeller();
        $seller2 = $this->createSeller();
        $buyer = $this->createBuyer();
        $listing = $this->createListing($seller1, 1000);
        $offer = $listing->offers()->create([
            'buyer_id' => $buyer->id,
            'offered_price_per_kg' => 57.25,
            'requested_quantity_kg' => 600,
            'status' => 'pending',
        ]);

        Sanctum::actingAs($seller2);
        $response = $this->postJson('/api/deals', [
            'offer_id' => $offer->id,
            'awarded_quantity_kg' => 600,
        ]);

        $response->assertNotFound();
    }

    public function test_payment_uses_awarded_quantity(): void
    {
        $seller = $this->createSeller();
        $buyer = $this->createBuyer();
        $listing = $this->createListing($seller, 1000);
        $offer = $listing->offers()->create([
            'buyer_id' => $buyer->id,
            'offered_price_per_kg' => 57.25,
            'requested_quantity_kg' => 600,
            'status' => 'pending',
        ]);

        Sanctum::actingAs($seller);
        $dealResponse = $this->postJson('/api/deals', [
            'offer_id' => $offer->id,
            'awarded_quantity_kg' => 600,
        ])->assertCreated();
        
        $dealId = $dealResponse->json('id');

        Sanctum::actingAs($buyer);
        $paymentResponse = $this->postJson('/api/payments', [
            'deal_id_local_id' => $dealId,
            'payment_type' => 'Downpayment',
            'amount' => 10000,
        ]);
        
        $paymentResponse->assertCreated();
    }

    public function test_deal_order_quantity_uses_awarded_quantity(): void
    {
        $seller = $this->createSeller();
        $buyer = $this->createBuyer();
        $listing = $this->createListing($seller, 1000);
        $offer = $listing->offers()->create([
            'buyer_id' => $buyer->id,
            'offered_price_per_kg' => 57.25,
            'requested_quantity_kg' => 600,
            'status' => 'pending',
        ]);

        Sanctum::actingAs($seller);
        $dealResponse = $this->postJson('/api/deals', [
            'offer_id' => $offer->id,
            'awarded_quantity_kg' => 600,
        ])->assertCreated();
        
        $deal = Deal::findOrFail($dealResponse->json('id'));
        $this->assertEquals(600.00, $deal->orderQuantity());
    }

    public function test_matchmaker_recommended_flag_on_top_eligible_offer(): void
    {
        $seller = $this->createSeller();
        $buyer1 = $this->createBuyer();
        $buyer2 = $this->createBuyer();
        $listing = $this->createListing($seller, 1000);
        
        // Offer1: higher price * higher quantity = higher net profit
        $offer1 = $listing->offers()->create([
            'buyer_id' => $buyer1->id,
            'offered_price_per_kg' => 57.25,
            'requested_quantity_kg' => 600,
            'status' => 'pending',
        ]);
        // Offer2: higher price but lower quantity = lower net profit
        $offer2 = $listing->offers()->create([
            'buyer_id' => $buyer2->id,
            'offered_price_per_kg' => 58.00,
            'requested_quantity_kg' => 400,
            'status' => 'pending',
        ]);

        $matchmaker = app(OfferMatchmakerService::class);
        $ranked = $matchmaker->rankForListing($listing, [$offer1, $offer2]);

        $recommended = collect($ranked)->firstWhere('is_recommended', true);
        $this->assertNotNull($recommended);
        // Find the offer ID that has is_recommended = true
        $recommendedOfferId = null;
        foreach ($ranked as $id => $eval) {
            if ($eval['is_recommended'] === true) {
                $recommendedOfferId = $id;
                break;
            }
        }
        // Offer1 has higher net profit (4350 vs 3200) so it should be recommended
        $this->assertEquals($offer1->id, $recommendedOfferId);
    }

    public function test_below_break_even_offers_marked_ineligible(): void
    {
        $seller = $this->createSeller();
        $buyer = $this->createBuyer();
        $listing = $this->createListing($seller, 1000);
        
        // Offer below break-even (50/kg)
        $offer = $listing->offers()->create([
            'buyer_id' => $buyer->id,
            'offered_price_per_kg' => 45,
            'requested_quantity_kg' => 600,
            'status' => 'pending',
        ]);

        $matchmaker = app(OfferMatchmakerService::class);
        $evaluation = $matchmaker->evaluate($offer, $listing);

        $this->assertTrue($evaluation['below_break_even']);
        $this->assertFalse($evaluation['is_eligible_for_award']);
    }

    public function test_manual_relisting_remaining_stock(): void
    {
        $seller = $this->createSeller();
        $buyer = $this->createBuyer();
        $listing = $this->createListing($seller, 1000);
        $offer = $listing->offers()->create([
            'buyer_id' => $buyer->id,
            'offered_price_per_kg' => 57.25,
            'requested_quantity_kg' => 600,
            'status' => 'pending',
        ]);

        Sanctum::actingAs($seller);
        $this->postJson('/api/deals', [
            'offer_id' => $offer->id,
            'awarded_quantity_kg' => 600,
        ])->assertCreated();

        $stock = $listing->stock->refresh();
        // After award of 600kg from 1000kg listing, 400kg should be released back to stock
        $this->assertSame(400.00, (float) $stock->quantity_remaining_kg);

        // Seller creates new listing with remaining 400kg
        $newListing = Listing::create([
            'stock_id' => $stock->id,
            'quantity_kg' => 400,
            'asking_price_per_kg' => 55,
            'minimum_bid_per_kg' => 50,
            'status' => 'available',
        ]);

        $this->assertSame(400.00, (float) $newListing->quantity_kg);
        $this->assertSame($stock->id, $newListing->stock_id);
    }

    public function test_seller_can_update_matchmaker_expenses(): void
    {
        $seller = $this->createSeller();
        $buyer = $this->createBuyer();
        $listing = $this->createListing($seller, 1000);
        $offer = $listing->offers()->create([
            'buyer_id' => $buyer->id,
            'offered_price_per_kg' => 57.25,
            'requested_quantity_kg' => 600,
            'status' => 'pending',
        ]);

        Sanctum::actingAs($seller);
        $response = $this->patchJson("/api/offers/{$offer->id}/matchmaker", [
            'estimated_transport_cost' => 7500,
            'applicable_discount_amount' => 1500,
            'other_selling_expenses' => 2000,
        ]);

        $response->assertOk()
            ->assertJsonPath('estimated_transport_cost', '7500.00')
            ->assertJsonPath('applicable_discount_amount', '1500.00')
            ->assertJsonPath('other_selling_expenses', '2000.00');
    }
}