<?php

namespace Tests\Feature;

use App\Models\Crop;
use App\Models\Cycle;
use App\Models\Deal;
use App\Models\Listing;
use App\Models\Offer;
use App\Models\Payment;
use App\Models\Stock;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class AdminMarketplaceTest extends TestCase
{
    use RefreshDatabase;

    public function test_admin_listing_changes_require_a_reason_and_are_audited(): void
    {
        [$listing] = $this->createListing();
        $admin = User::factory()->admin()->create();

        $this->actingAs($admin, 'sanctum')
            ->patchJson("/api/listings/{$listing->id}", [
                'asking_price_per_kg' => 58.5,
            ])
            ->assertNotFound();

        $this->patchJson("/api/admin/marketplace/listings/{$listing->id}", [
            'asking_price_per_kg' => 58.5,
            'status' => 'paused',
        ])
            ->assertUnprocessable()
            ->assertJsonValidationErrors('reason');

        $this->patchJson("/api/admin/marketplace/listings/{$listing->id}", [
            'asking_price_per_kg' => 58.5,
            'status' => 'paused',
            'reason' => 'Pause for review',
        ])->assertOk()->assertJsonPath('status', 'paused');

        $this->assertDatabaseHas('admin_marketplace_edits', [
            'target_type' => 'listing',
            'target_id' => $listing->id,
            'action' => 'listing_updated',
            'reason' => 'Pause for review',
            'edited_by' => $admin->id,
        ]);
    }

    public function test_non_admin_cannot_use_admin_marketplace_actions(): void
    {
        [$listing] = $this->createListing();
        $buyer = User::factory()->buyer()->create();

        $this->actingAs($buyer, 'sanctum')
            ->patchJson("/api/admin/marketplace/listings/{$listing->id}", [
                'asking_price_per_kg' => 58.5,
                'reason' => 'Requested update',
            ])
            ->assertForbidden();

        $this->assertSame('50.00', $listing->fresh()->asking_price_per_kg);
        $this->assertDatabaseCount('admin_marketplace_edits', 0);
    }

    public function test_admin_can_reject_only_pending_offers_and_the_decision_is_audited(): void
    {
        [$listing] = $this->createListing();
        $buyer = User::factory()->buyer()->create();
        $offer = Offer::create([
            'buyer_id' => $buyer->id,
            'listing_id' => $listing->id,
            'offered_price_per_kg' => 55,
            'status' => 'pending',
        ]);
        $admin = User::factory()->admin()->create();

        $this->actingAs($admin, 'sanctum')
            ->postJson("/api/admin/marketplace/offers/{$offer->id}/reject", [
                'reason' => 'Duplicate or invalid offer',
            ])
            ->assertOk()
            ->assertJsonPath('status', 'rejected');

        $this->assertDatabaseHas('admin_marketplace_edits', [
            'target_type' => 'offer',
            'target_id' => $offer->id,
            'action' => 'offer_rejected',
            'edited_by' => $admin->id,
        ]);
    }

    public function test_admin_deal_term_corrections_are_reasoned_and_do_not_change_price(): void
    {
        [$listing] = $this->createListing();
        $buyer = User::factory()->buyer()->create();
        $offer = Offer::create([
            'buyer_id' => $buyer->id,
            'listing_id' => $listing->id,
            'offered_price_per_kg' => 55,
            'status' => 'accepted',
        ]);
        $deal = Deal::create([
            'offer_id' => $offer->id,
            'agreed_price_per_kg' => 55,
            'agree_price_per_kg' => 55,
            'status' => 'locked',
            'due_date' => '2026-12-10',
        ]);
        $admin = User::factory()->admin()->create();

        $this->actingAs($admin, 'sanctum')
            ->patchJson("/api/admin/marketplace/deals/{$deal->id}/terms", [
                'due_date' => '2026-12-20',
                'reason' => 'Corrected due date',
            ])
            ->assertOk()
            ->assertJsonPath('due_date', '2026-12-20');

        $this->assertSame('55.00', $deal->fresh()->agreed_price_per_kg);
        $this->assertDatabaseHas('admin_marketplace_edits', [
            'target_type' => 'deal',
            'target_id' => $deal->id,
            'action' => 'deal_terms_updated',
            'reason' => 'Corrected due date',
        ]);
    }

    public function test_transaction_resources_require_authentication_and_payrex_payments_are_immutable(): void
    {
        $this->getJson('/api/deals')->assertUnauthorized();

        [$listing] = $this->createListing();
        $buyer = User::factory()->buyer()->create();
        $offer = Offer::create([
            'buyer_id' => $buyer->id,
            'listing_id' => $listing->id,
            'offered_price_per_kg' => 55,
            'status' => 'accepted',
        ]);
        $deal = Deal::create([
            'offer_id' => $offer->id,
            'agreed_price_per_kg' => 55,
            'agree_price_per_kg' => 55,
            'status' => 'locked',
        ]);
        $admin = User::factory()->admin()->create();
        $payment = Payment::create([
            'deal_id_local_id' => $deal->id,
            'amount' => 100,
            'payment_status' => 'succeeded',
            'payrex_checkout_id' => 'checkout_example',
            'payrex_payment_id' => 'payment_example',
        ]);

        $this->actingAs($admin, 'sanctum')
            ->patchJson("/api/payments/{$payment->id}", ['amount' => 1])
            ->assertStatus(409);

        $this->deleteJson("/api/payments/{$payment->id}")->assertStatus(409);
        $this->assertSame('100.00', $payment->fresh()->amount);
    }

    private function createListing(): array
    {
        $manager = User::factory()->manager()->create();
        $crop = Crop::create(['crop_name' => 'Mango']);
        $cycle = Cycle::create([
            'crop_id' => $crop->id,
            'farmer_id' => $manager->id,
            'total_puhunan' => 1000,
        ]);
        $stock = Stock::create([
            'cycle_id' => $cycle->id,
            'quantity_harvested_kg' => 100,
            'quantity_remaining_kg' => 100,
            'quality_grade' => 'Good',
        ]);
        $listing = Listing::create([
            'stock_id' => $stock->id,
            'quantity_kg' => 20,
            'asking_price_per_kg' => 50,
            'status' => 'available',
        ]);

        return [$listing, $manager];
    }
}
