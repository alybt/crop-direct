<?php

namespace Tests\Feature;

use App\Models\Branch;
use App\Models\Crop;
use App\Models\FarmBusiness;
use App\Models\Cycle;
use App\Models\Listing;
use App\Models\Offer;
use App\Models\Stock;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use RuntimeException;
use Tests\TestCase;

class OfferAwardTest extends TestCase
{
    use RefreshDatabase;

    protected function migrateFreshUsing(): array
    {
        // The users migration already creates sessions.
        return [
            '--realpath' => true,
            '--path' => array_values(array_filter(
                glob(database_path('migrations/*.php')),
                fn (string $path): bool => !str_ends_with($path, '_create_sessions_table.php'),
            )),
        ];
    }

    public function test_award_persists_private_results_and_preserves_deal_workflow(): void
    {
        $seller = $this->user('manager');
        $winner = $this->user('buyer');
        $loser = $this->user('buyer');
        $listing = $this->listing($seller);
        $otherListing = $this->listing($seller);

        $this->getJson('/api/offers')->assertUnauthorized();
        $this->postJson('/api/deals')->assertUnauthorized();

        Sanctum::actingAs($winner);
        $winnerId = $this->postJson('/api/offers', [
            'listing_id' => $listing->id,
            'buyer_id' => $loser->id,
            'offered_price_per_kg' => 57.25,
        ])->assertCreated()->assertJsonPath('buyer_id', $winner->id)->json('id');
        $winningOffer = Offer::findOrFail($winnerId);
        $losingOffer = $this->offer($listing, $loser);
        $otherOffer = $this->offer($otherListing, $loser);
        $excluded = [
            'withdrawn' => $this->offer($listing, $loser, 'withdrawn'),
            'cancelled' => $this->offer($listing, $loser, 'cancelled'),
            'expired' => $this->offer($listing, $loser, 'expired'),
            'rejected' => $this->offer($listing, $loser, 'rejected'),
        ];
        $pastDue = $this->offer($listing, $loser);
        $pastDue->update(['valid_until' => now()->subDay()]);

        $this->getJson("/api/offers/{$winningOffer->id}")->assertJsonPath('status', 'pending');
        $this->getJson("/api/offers/{$losingOffer->id}")->assertNotFound();
        $this->getJson("/api/offers?listing_id={$listing->id}&buyer_id={$loser->id}")->assertExactJson([]);
        $this->getJson("/api/listings/{$listing->id}")->assertJsonMissingPath('offers');
        $this->getJson("/api/users/{$loser->id}")->assertJsonMissingPath('offers');
        $this->postJson('/api/deals', ['offer_id' => $winningOffer->id])->assertForbidden();
        $this->patchJson("/api/offers/{$winningOffer->id}", ['status' => 'accepted'])->assertUnprocessable();
        $this->patchJson("/api/users/{$winner->id}", ['role' => 'manager'])->assertForbidden();
        $this->patchJson("/api/users/{$seller->id}", ['password' => 'another-password'])->assertForbidden();

        Sanctum::actingAs($this->user('manager'));
        $this->postJson('/api/deals', ['offer_id' => $winningOffer->id])->assertNotFound();
        $this->getJson("/api/offers?listing_id={$listing->id}")->assertExactJson([]);
        $this->patchJson("/api/cycles/{$listing->stock->cycle_id}", ['farmer_id' => $winner->id])->assertNotFound();
        $this->patchJson("/api/stocks/{$listing->stock_id}", ['cycle_id' => $otherListing->stock->cycle_id])->assertNotFound();
        $this->patchJson("/api/listings/{$listing->id}", ['stock_id' => $otherListing->stock_id])->assertNotFound();

        Sanctum::actingAs($seller);
        $this->getJson("/api/offers/{$losingOffer->id}")->assertJsonPath('status', 'pending');
        $this->postJson('/api/deals', ['offer_id' => $pastDue->id])->assertConflict();
        $this->patchJson("/api/offers/{$winningOffer->id}", ['status' => 'accepted'])->assertUnprocessable();
        $dealId = $this->postJson('/api/deals', [
            'offer_id' => $winningOffer->id,
            'delivery_date' => '2026-12-10',
            'agree_price_per_kg' => 1,
        ])->assertCreated()
            ->assertJsonPath('status', 'pending_downpayment')
            ->assertJsonPath('agree_price_per_kg', '57.25')
            ->assertJsonPath('offer.status', 'accepted')
            ->json('id');

        $this->postJson('/api/deals', ['offer_id' => $winningOffer->id])->assertConflict();
        $this->postJson('/api/deals', ['offer_id' => $losingOffer->id])->assertConflict();
        $this->assertDatabaseCount('deals', 1);
        $this->getJson("/api/offers/{$losingOffer->id}")->assertJsonPath('status', 'lost');
        $this->getJson("/api/offers/{$otherOffer->id}")->assertJsonPath('status', 'pending');
        foreach ($excluded as $status => $offer) {
            $this->assertDatabaseHas('offers', ['id' => $offer->id, 'status' => $status]);
        }
        $this->assertDatabaseHas('offers', ['id' => $pastDue->id, 'status' => 'pending']);
        $this->getJson("/api/offers/{$pastDue->id}")->assertJsonPath('status', 'expired');

        Sanctum::actingAs($loser);
        $this->getJson("/api/offers/{$losingOffer->id}")->assertJsonPath('status', 'lost');
        $this->getJson("/api/offers/{$winningOffer->id}")->assertNotFound();
        $this->getJson("/api/deals/{$dealId}")->assertNotFound();
        $this->getJson('/api/deals')->assertExactJson([]);
        $this->getJson("/api/listings/{$listing->id}")->assertJsonPath('bidding_closed', true);
        $this->postJson('/api/offers', [
            'listing_id' => $listing->id,
            'offered_price_per_kg' => 60,
        ])->assertConflict();

        Sanctum::actingAs($winner);
        $this->getJson("/api/offers/{$winningOffer->id}")->assertJsonPath('status', 'accepted');
        $this->postJson('/api/payments', [
            'deal_id_local_id' => $dealId,
            'payment_type' => 'Downpayment',
            'amount' => 100,
        ])->assertCreated();
        $this->patchJson("/api/deals/{$dealId}", ['status' => 'buyer_confirmed'])->assertOk();
        $this->getJson("/api/deals/{$dealId}")
            ->assertJsonPath('status', 'buyer_confirmed')
            ->assertJsonPath('payments.0.amount', '100.00');

        Sanctum::actingAs($seller);
        $this->patchJson("/api/deals/{$dealId}", ['status' => 'cancelled'])->assertOk();
        $this->getJson("/api/offers/{$winningOffer->id}")->assertJsonPath('status', 'accepted');
        $this->getJson("/api/offers/{$losingOffer->id}")->assertJsonPath('status', 'lost');

        Sanctum::actingAs($loser);
        $this->postJson('/api/offers', [
            'listing_id' => $listing->id,
            'offered_price_per_kg' => 61,
        ])->assertConflict();
        $freshListing = $this->listing($seller);
        $nextOfferId = $this->postJson('/api/offers', [
            'listing_id' => $freshListing->id,
            'offered_price_per_kg' => 61,
        ])->assertCreated()->assertJsonPath('status', 'pending')->json('id');
        Sanctum::actingAs($seller);
        $this->postJson('/api/deals', ['offer_id' => $nextOfferId])->assertCreated();
        $this->getJson("/api/offers/{$losingOffer->id}")->assertJsonPath('status', 'lost');
        $this->getJson("/api/offers/{$otherOffer->id}")->assertJsonPath('status', 'pending');
    }

    public function test_award_rolls_back_when_the_offer_update_fails(): void
    {
        $seller = $this->user('manager');
        $listing = $this->listing($seller);
        $selected = $this->offer($listing, $this->user('buyer'));
        $other = $this->offer($listing, $this->user('buyer'));

        Offer::updated(static function (Offer $offer): void {
            if ($offer->status === Offer::AWARDED) {
                throw new RuntimeException('Simulated offer update failure.');
            }
        });

        Sanctum::actingAs($seller);
        $this->withoutExceptionHandling();
        try {
            $this->postJson('/api/deals', ['offer_id' => $selected->id]);
            $this->fail('The simulated update failure did not occur.');
        } catch (RuntimeException $exception) {
            $this->assertSame('Simulated offer update failure.', $exception->getMessage());
        }

        $this->assertDatabaseCount('deals', 0);
        $this->assertSame(Offer::PENDING, $selected->fresh()->status);
        $this->assertSame(Offer::PENDING, $other->fresh()->status);
    }

    private function user(string $role): User
    {
        $user = User::create([
            'first_name' => 'Test',
            'last_name' => 'User',
            'email' => fake()->unique()->safeEmail(),
            'password' => 'test-password',
            'role' => $role,
            'verification' => 'verified',
        ]);
        if ($role === 'manager') {
            $user->sellerApplication()->create(['status' => 'approved']);
        }

        return $user;
    }

    private function listing(User $seller): Listing
    {
        $branch = $seller->managedBranches()->first();
        if (! $branch) {
            $owner = $this->user('business_owner');
            $business = FarmBusiness::create(['owner_user_id' => $owner->id, 'business_name' => 'Award fixture']);
            $branch = Branch::create([
                'owner_id' => $owner->id, 'farm_business_id' => $business->id,
                'manager_id' => $seller->id, 'name' => 'Award Branch',
            ]);
            $branch->forceFill(['manager_can_sell' => true])->save();
        }
        $cycle = Cycle::create([
            'crop_id' => Crop::create(['crop_name' => 'Mango'])->id,
            'farmer_id' => $seller->id,
            'branch_id' => $branch->id,
        ]);
        $stock = Stock::create(['cycle_id' => $cycle->id, 'quantity_harvested_kg' => 100]);

        return Listing::create(['stock_id' => $stock->id, 'quantity_kg' => 100, 'status' => 'available']);
    }

    private function offer(Listing $listing, User $buyer, string $status = 'pending'): Offer
    {
        return $listing->offers()->create([
            'buyer_id' => $buyer->id,
            'offered_price_per_kg' => 50,
            'status' => $status,
        ]);
    }
}
