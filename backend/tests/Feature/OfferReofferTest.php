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
