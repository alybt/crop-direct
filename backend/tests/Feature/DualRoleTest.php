<?php

namespace Tests\Feature;

use App\Models\Branch;
use App\Models\FarmBusiness;
use App\Models\Cycle;
use App\Models\Listing;
use App\Models\Stock;
use App\Models\Crop;
use App\Models\Deal;
use App\Models\Offer;
use App\Models\Payment;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class DualRoleTest extends TestCase
{
    use RefreshDatabase;

    protected function migrateFreshUsing(): array
    {
        return [
            '--realpath' => true,
            '--path' => array_values(array_filter(
                glob(database_path('migrations/*.php')),
                fn (string $path): bool => !str_ends_with($path, '_create_sessions_table.php'),
            )),
        ];
    }

    public function test_same_session_requires_approval_and_preserves_ownership_and_history(): void
    {
        $registration = $this->postJson('/api/register', [
            'first_name' => 'Jamie',
            'last_name' => 'Buyer',
            'birthdate' => '1990-01-01',
            'email' => 'jamie@example.com',
            'phone' => '09181234567',
            'password' => 'test-password',
            'password_confirmation' => 'test-password',
            'verify_channel' => 'email',
            'role' => 'buyer',
            'verification' => 'verified',
            'company_name' => 'Jamie Farm',
            'business_type' => 'Farm',
            'tin_dti_number' => '123456789',
            'street' => 'Farm Road',
            'barangay' => 'Central',
            'city_municipality' => 'Ipil',
            'province' => 'Zamboanga Sibugay',
            'region' => 'Region IX',
            'postal_code' => '7001',
        ])->assertCreated()
            ->assertJsonPath('user.role', 'buyer')
            ->assertJsonPath('user.verification', 'unverified')
            ->assertJsonPath('user.assigned_roles', ['buyer'])
            ->assertJsonPath('user.seller_status', 'not_applied');
        $id = $registration->json('user.id');
        \Illuminate\Support\Facades\Storage::fake('local');
        $this->useToken($registration->json('token'));
        $this->postJson('/api/seller-application')->assertForbidden();
        $this->postJson('/api/documents', [
            'document_type' => 'Passport',
            'document_category' => 'valid_id',
            'file' => \Illuminate\Http\UploadedFile::fake()->create('id.pdf', 10, 'application/pdf'),
        ])->assertCreated();
        $buyerToken = $this->postJson('/api/verification/login', [
            'challenge_token' => $registration->json('challenge_token'),
            'email_code' => $registration->json('codes.email'),
        ])->assertOk()->assertJsonPath('user.assigned_roles', ['buyer'])->json('token');
        $admin = User::create([
            'first_name' => 'Admin',
            'last_name' => 'Reviewer',
            'email' => 'admin@example.com',
            'password' => 'test-password',
            'role' => 'admin',
        ]);
        $adminToken = $admin->createToken('test')->plainTextToken;

        $this->useToken($buyerToken);
        $this->getJson('/api/cycles')->assertForbidden();
        $this->getJson('/api/workers')->assertForbidden();
        $this->patchJson('/api/user/active-role', ['role' => 'manager'])->assertForbidden();
        $this->patchJson("/api/seller-applications/{$id}", ['status' => 'approved'])->assertForbidden();
        $this->postJson('/api/seller-application')->assertCreated()->assertJsonPath('seller_status', 'pending');
        $this->patchJson('/api/user/active-role', ['role' => 'manager'])->assertForbidden();
        $this->getJson("/api/seller-applications/{$id}/document")->assertForbidden();

        $this->useToken($adminToken);
        $this->patchJson('/api/user/active-role', ['role' => 'buyer'])->assertForbidden();
        $this->getJson('/api/seller-applications')->assertOk()
            ->assertJsonPath('0.has_document', false)
            ->assertJsonMissingPath('0.document_path');
        $this->getJson("/api/seller-applications/{$id}/document")->assertNotFound();
        $this->patchJson("/api/seller-applications/{$id}", ['status' => 'rejected'])->assertUnprocessable();
        $this->patchJson("/api/seller-applications/{$id}", [
            'status' => 'rejected',
            'reason' => 'The scan is unreadable.',
        ])->assertOk();

        $this->useToken($buyerToken);
        $this->getJson('/api/user')->assertJsonPath('seller_rejection_reason', 'The scan is unreadable.');
        $this->patchJson('/api/user/active-role', ['role' => 'manager'])->assertForbidden();
        $this->postJson('/api/seller-application')->assertCreated();

        $this->useToken($adminToken);
        $this->patchJson("/api/seller-applications/{$id}", ['status' => 'approved'])
            ->assertOk()->assertJsonPath('assigned_roles', ['buyer', 'manager']);
        $this->getJson('/api/cycles')->assertOk();

        $this->useToken($buyerToken);
        $this->patchJson('/api/user/active-role', ['role' => 'manager'])
            ->assertOk()->assertJsonPath('id', $id)->assertJsonPath('role', 'manager');
        $this->useToken($buyerToken);
        $this->getJson('/api/user')->assertJsonPath('active_role', 'manager');
        $owner = User::create([
            'first_name' => 'Test', 'last_name' => 'Owner', 'email' => 'branch-owner@example.test',
            'password' => 'fixture-password', 'role' => 'business_owner', 'verification' => 'verified',
        ]);
        $business = FarmBusiness::create(['owner_user_id' => $owner->id, 'business_name' => 'Fixture Farm']);
        $branch = Branch::create([
            'farm_business_id' => $business->id, 'owner_id' => $owner->id,
            'manager_id' => $id, 'name' => 'Fixture Branch',
        ]);
        $branch->forceFill(['manager_can_sell' => true])->save();
        $this->getJson('/api/workers')->assertOk();
        $cycle = $this->postJson('/api/cycles', [
            'branch_id' => $branch->id,
            'crop_id' => Crop::create(['crop_name' => 'Mango'])->id,
            'farmer_id' => $id,
            'total_puhunan' => 200,
            'starting_date' => '2026-11-28',
            'end_date' => '2026-11-30',
        ])->assertCreated()->json('id');
        $stock = $this->postJson('/api/stocks', [
            'cycle_id' => $cycle, 'quantity_harvested_kg' => 100,
        ])->assertCreated()->json('id');
        $listing = $this->postJson('/api/listings', [
            'stock_id' => $stock, 'quantity_kg' => 100, 'asking_price_per_kg' => 50, 'status' => 'available',
        ])->assertCreated()->json('id');

        $ownOffer = Offer::create(['listing_id' => $listing, 'buyer_id' => $id, 'status' => 'pending']);
        $this->postJson('/api/deals', ['offer_id' => $ownOffer->id])->assertForbidden();
        $otherBuyer = User::factory()->create(['role' => 'buyer', 'verification' => 'verified']);
        $acceptedOffer = Offer::create([
            'listing_id' => $listing, 'buyer_id' => $otherBuyer->id,
            'offered_price_per_kg' => 60, 'requested_quantity_kg' => 40, 'status' => 'pending',
        ]);
        $existingDeal = $this->postJson('/api/deals', ['offer_id' => $acceptedOffer->id])
            ->assertCreated()->json('id');
        $openListing = $this->postJson('/api/listings', [
            'stock_id' => $stock, 'quantity_kg' => 20, 'asking_price_per_kg' => 50,
        ])->assertCreated()->json('id');
        $pendingOffer = Offer::create([
            'listing_id' => $openListing, 'buyer_id' => $otherBuyer->id,
            'offered_price_per_kg' => 60, 'status' => 'pending',
        ]);
        $legacyCycle = Cycle::create(['crop_id' => Cycle::findOrFail($cycle)->crop_id, 'farmer_id' => $id]);
        $legacyStock = Stock::create(['cycle_id' => $legacyCycle->id, 'quantity_harvested_kg' => 10]);
        $legacyListing = Listing::create(['stock_id' => $legacyStock->id, 'quantity_kg' => 10]);
        $otherOffer = Offer::create(['listing_id' => $legacyListing->id, 'buyer_id' => $admin->id, 'status' => 'pending']);
        $history = Deal::create(['offer_id' => $otherOffer->id, 'status' => 'cancelled']);

        $this->patchJson('/api/user/active-role', ['role' => 'buyer'])->assertOk();
        $this->useToken($buyerToken);
        $this->getJson('/api/user')->assertJsonPath('role', 'buyer');
        $this->getJson("/api/cycles/{$cycle}")->assertNotFound();
        $this->getJson("/api/listings/{$listing}")->assertJsonMissingPath('stock.cycle.total_puhunan');
        $this->getJson("/api/deals/{$history->id}")->assertOk();
        $this->patchJson("/api/deals/{$history->id}", ['status' => 'completed'])->assertNotFound();
        $this->postJson('/api/offers', [
            'listing_id' => $listing, 'offered_price_per_kg' => 60,
        ])->assertForbidden();
        $this->patchJson('/api/user/active-role', ['role' => 'manager'])->assertOk();

        $this->useToken($adminToken);
        $this->patchJson("/api/seller-applications/{$id}", [
            'status' => 'revoked', 'reason' => 'Permit expired.',
        ])->assertOk()->assertJsonPath('assigned_roles', ['buyer', 'manager']);
        $this->useToken($buyerToken);
        $this->getJson('/api/user')->assertJsonPath('role', 'manager')->assertJsonPath('seller_status', 'revoked');
        $this->assertSame($id, $branch->fresh()->manager_id);
        $this->getJson('/api/workers?branch_id='.$branch->id)->assertOk();
        $this->getJson("/api/cycles/{$cycle}")->assertOk();
        $this->postJson('/api/listings', [
            'stock_id' => $stock, 'quantity_kg' => 10, 'asking_price_per_kg' => 50,
        ])->assertForbidden();
        $this->postJson('/api/listings', [
            'components' => [['stock_id' => $stock, 'quantity_kg' => 10, 'puhunan_per_kg' => 1]],
            'asking_price_per_kg' => 50,
        ])->assertForbidden();
        $this->postJson('/api/deals', ['offer_id' => $pendingOffer->id])->assertForbidden();
        $this->postJson('/api/local-buys', ['stock_id' => $stock, 'quantity' => 1, 'price_per_kg' => 50])->assertForbidden();
        $this->getJson("/api/deals/{$existingDeal}")->assertOk();
        $this->patchJson("/api/deals/{$existingDeal}", ['status' => 'cancelled'])->assertOk();
        $this->patchJson('/api/user/active-role', ['role' => 'buyer'])->assertOk();
        $this->useToken($buyerToken);
        $this->getJson("/api/cycles/{$cycle}")->assertNotFound();
        $this->patchJson('/api/user/active-role', ['role' => 'manager'])->assertOk();
        $this->getJson("/api/deals/{$history->id}")->assertOk();
        $this->assertDatabaseHas('cycles', ['id' => $cycle, 'farmer_id' => $id, 'total_puhunan' => 200]);
        $this->assertDatabaseHas('deals', ['id' => $history->id, 'status' => 'cancelled']);
    }

    public function test_verified_manager_automatically_gets_buyer_mode(): void
    {
        $manager = User::create([
            'first_name' => 'Verified',
            'last_name' => 'Manager',
            'email' => 'manager@example.com',
            'password' => 'test-password',
            'role' => 'manager',
            'verification' => 'verified',
        ]);
        $manager->sellerApplication()->create(['status' => 'approved']);

        $migration = require database_path('migrations/2026_11_27_020000_grant_buyer_role_to_approved_managers.php');
        $migration->up();
        $migration->up();
        $this->assertDatabaseCount('user_role_grants', 1);

        $token = $manager->createToken('test')->plainTextToken;
        $this->useToken($token);
        $this->getJson('/api/user')->assertJsonPath('role', 'manager')
            ->assertJsonPath('assigned_roles', ['manager', 'buyer']);
        $this->patchJson('/api/user/active-role', ['role' => 'buyer'])->assertOk()
            ->assertJsonPath('role', 'buyer');
        $this->useToken($token);
        $this->patchJson('/api/user/active-role', ['role' => 'manager'])->assertOk()
            ->assertJsonPath('role', 'manager');

        $manager->sellerApplication()->update(['status' => 'revoked']);
        $this->useToken($token);
        $this->getJson('/api/user')->assertJsonPath('role', 'buyer');
        $this->getJson('/api/workers')->assertForbidden();
        $this->patchJson('/api/user/active-role', ['role' => 'manager'])->assertForbidden();
    }

    public function test_revoked_legacy_seller_can_confirm_existing_payment_without_reopening_selling(): void
    {
        $seller = User::factory()->create(['role' => 'buyer', 'verification' => 'verified']);
        $seller->sellerApplication()->create(['status' => 'revoked']);
        $buyer = User::factory()->create(['role' => 'buyer', 'verification' => 'verified']);
        $cycle = Cycle::create(['farmer_id' => $seller->id, 'crop_id' => Crop::create(['crop_name' => 'Mango'])->id]);
        $stock = Stock::create(['cycle_id' => $cycle->id, 'quantity_harvested_kg' => 10]);
        $listing = Listing::create(['stock_id' => $stock->id, 'quantity_kg' => 10]);
        $offer = Offer::create(['buyer_id' => $buyer->id, 'listing_id' => $listing->id, 'status' => 'accepted']);
        $deal = Deal::create(['offer_id' => $offer->id, 'status' => 'pending_downpayment']);
        $payment = Payment::create(['deal_id_local_id' => $deal->id, 'amount' => 100, 'payment_status' => 'pending_confirmation']);

        $paymentUrl = "/api/payments/{$payment->id}/confirm-receipt";
        $this->useToken($buyer->createToken('test')->plainTextToken);
        $this->patchJson($paymentUrl)->assertForbidden();

        $this->useToken($seller->createToken('test')->plainTextToken);
        $this->getJson("/api/deals/{$deal->id}")->assertOk()->assertJsonPath('can_manage_fulfillment', true);
        $this->patchJson($paymentUrl)->assertOk()->assertJsonPath('payment_status', 'recorded');
        $this->postJson('/api/deals', ['offer_id' => $offer->id])->assertForbidden();
        $this->postJson('/api/listings', ['stock_id' => $stock->id, 'quantity_kg' => 5, 'asking_price_per_kg' => 50])->assertForbidden();
    }

    private function useToken(string $token): void
    {
        $this->app['auth']->guard('web')->logout();
        $this->app['auth']->forgetGuards();
        $this->withToken($token);
    }

}
