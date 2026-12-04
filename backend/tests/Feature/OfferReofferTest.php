<?php

namespace Tests\Feature;

use App\Models\Deal;
use App\Models\Listing;
use App\Models\Offer;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class OfferReofferTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->seed();
        $actor = \App\Models\User::where('email', 'buyer@cropdirect.ph')->firstOrFail();
        \Laravel\Sanctum\Sanctum::actingAs($actor);
    }

    public function test_buyer_can_bid_again_after_offer_was_rejected(): void
    {
        $offer = Offer::firstOrFail();
        $offer->update(['status' => 'rejected']);
        Deal::where('offer_id', $offer->id)->update(['status' => 'cancelled']);

        $this->postJson('/api/offers', $this->payload($offer))
            ->assertCreated()
            ->assertJsonPath('status', 'pending');

        $this->assertSame(2, Offer::where('buyer_id', $offer->buyer_id)
            ->where('listing_id', $offer->listing_id)
            ->count());
    }

    public function test_buyer_can_bid_again_after_offer_was_withdrawn(): void
    {
        $offer = Offer::firstOrFail();
        $offer->update(['status' => 'withdrawn']);
        Deal::where('offer_id', $offer->id)->update(['status' => 'cancelled']);

        $this->postJson('/api/offers', $this->payload($offer))->assertCreated();
    }

    public function test_buyer_can_bid_again_after_offer_was_expired(): void
    {
        $offer = Offer::firstOrFail();
        $offer->update(['status' => 'expired']);
        Deal::where('offer_id', $offer->id)->update(['status' => 'cancelled']);

        $this->postJson('/api/offers', $this->payload($offer))->assertCreated();
    }

    public function test_buyer_can_bid_again_after_offer_was_cancelled(): void
    {
        $offer = Offer::firstOrFail();
        $offer->update(['status' => 'cancelled']);
        Deal::where('offer_id', $offer->id)->update(['status' => 'cancelled']);

        $this->postJson('/api/offers', $this->payload($offer))->assertCreated();
    }

    public function test_buyer_can_bid_again_after_accepted_deal_was_cancelled(): void
    {
        $offer = Offer::firstOrFail();
        Deal::where('offer_id', $offer->id)->update(['status' => 'cancelled']);

        $this->postJson('/api/offers', $this->payload($offer))
            ->assertCreated()
            ->assertJsonPath('buyer_id', $offer->buyer_id);
    }

    public function test_pending_offer_blocks_a_duplicate_bid(): void
    {
        $offer = Offer::firstOrFail();
        $offer->update(['status' => 'pending']);

        $this->postJson('/api/offers', $this->payload($offer))
            ->assertStatus(422)
            ->assertJsonPath('message', 'You already have an active offer on this lot. Update or withdraw it before bidding again.');
    }

    public function test_accepted_offer_with_active_deal_blocks_a_duplicate_bid(): void
    {
        $offer = Offer::firstOrFail();

        $this->assertSame('accepted', $offer->status);
        $this->postJson('/api/offers', $this->payload($offer))->assertStatus(422);
    }

    public function test_offer_list_exports_deal_status_for_cancelled_deal_detection(): void
    {
        $offer = Offer::firstOrFail();
        Deal::where('offer_id', $offer->id)->update(['status' => 'cancelled']);

        $this->getJson('/api/offers?listing_id='.$offer->listing_id)
            ->assertOk()
            ->assertJsonPath('0.deals.0.status', 'cancelled');
    }

    public function test_buyer_cannot_read_another_buyers_offer_or_seller_costs(): void
    {
        $ownOffer = Offer::firstOrFail();
        $otherBuyer = User::create([
            'first_name' => 'Other', 'last_name' => 'Buyer',
            'email' => 'other-buyer@example.test', 'password' => 'password',
            'role' => 'buyer', 'verification' => 'verified',
        ]);
        $otherOffer = Offer::create([
            'listing_id' => $ownOffer->listing_id,
            'buyer_id' => $otherBuyer->id,
            'offered_price_per_kg' => 62,
            'status' => 'pending',
        ]);

        Deal::where('offer_id', $ownOffer->id)->update(['estimated_net_profit' => 125]);

        $this->getJson('/api/offers?buyer_id='.$otherBuyer->id)->assertOk()->assertJsonCount(0);
        $this->getJson('/api/offers/'.$otherOffer->id)->assertNotFound();
        $this->getJson('/api/offers?listing_id='.$ownOffer->listing_id)
            ->assertOk()->assertJsonCount(1)->assertJsonPath('0.id', $ownOffer->id)
            ->assertJsonMissingPath('0.listing.stock.cycle.total_puhunan')
            ->assertJsonMissingPath('0.deals.0.estimated_net_profit');
        $dealUrl = '/api/deals/'.$ownOffer->deals()->firstOrFail()->id;
        $this->getJson($dealUrl)->assertOk()->assertJsonMissingPath('estimated_net_profit');

        \Laravel\Sanctum\Sanctum::actingAs(User::where('role', 'admin')->firstOrFail());
        $this->getJson($dealUrl)->assertOk()->assertJsonPath('estimated_net_profit', '125.00');
    }

    private function payload(Offer $offer): array
    {
        return [
            'buyer_id' => $offer->buyer_id,
            'listing_id' => $offer->listing_id,
            'offered_price_per_kg' => 56.50,
            'valid_until' => now()->addDays(5)->toDateString(),
            'verification' => 'verified',
        ];
    }
}
