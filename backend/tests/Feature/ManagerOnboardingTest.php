<?php

namespace Tests\Feature;

use App\Models\Branch;
use App\Models\Crop;
use App\Models\FarmBusiness;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class ManagerOnboardingTest extends TestCase
{
    use RefreshDatabase;

    public function test_signup_code_requires_branch_owner_review_and_keeps_selling_locked(): void
    {
        \Illuminate\Support\Facades\Storage::fake('local');
        [$owner, $branch, $otherBranch] = $this->business('signup-owner@example.test');
        [$otherOwner] = $this->business('other-signup-owner@example.test');

        Sanctum::actingAs($owner);
        $code = $this->postJson("/api/branches/{$branch->id}/regenerate-invite")
            ->assertOk()->json('invitation_code');
        $this->postJson('/api/invitations/verify', ['invitation_code' => $code])
            ->assertOk()->assertJsonPath('branch.id', $branch->id);

        $this->app['auth']->forgetGuards();
        $registered = $this->postJson('/api/register', [
            'first_name' => 'Ari',
            'last_name' => 'Manager',
            'birthdate' => '1990-01-01',
            'email' => 'invited-manager@example.test',
            'phone' => '09181234567',
            'password' => 'secret123',
            'password_confirmation' => 'secret123',
            'verify_channel' => 'phone',
            'role' => 'manager',
            'invitation_code' => $code,
        ])->assertCreated();
        $manager = User::findOrFail($registered->json('user.id'));

        $this->withToken($registered->json('token'))->postJson('/api/documents', [
            'document_type' => 'Passport',
            'document_category' => 'valid_id',
            'file' => \Illuminate\Http\UploadedFile::fake()->create('id.pdf', 10, 'application/pdf'),
        ])->assertCreated();
        $this->postJson('/api/verification/login', [
            'challenge_token' => $registered->json('challenge_token'),
            'channel' => 'phone',
            'code' => $registered->json('codes.phone'),
        ])->assertOk()->assertJsonPath('user.verification', 'pending');

        $review = "/api/branches/{$branch->id}/managers/{$manager->id}/review";
        Sanctum::actingAs($manager->fresh());
        $this->getJson("/api/branches/{$branch->id}")->assertForbidden();
        Sanctum::actingAs($otherOwner);
        $this->patchJson($review, ['status' => 'approved'])->assertForbidden();
        Sanctum::actingAs($owner);
        $this->patchJson($review, ['status' => 'approved'])->assertOk()
            ->assertJsonPath('branch.manager_id', $manager->id)
            ->assertJsonPath('branch.invitation_code', null);
        $this->assertFalse((bool) $branch->fresh()->manager_can_sell);

        Sanctum::actingAs($manager->fresh());
        $this->getJson("/api/branches/{$branch->id}")->assertOk();
        $this->getJson("/api/branches/{$otherBranch->id}")->assertForbidden();
        $this->assertFalse($manager->fresh()->sellerApproved());
    }

    public function test_owned_branch_review_and_business_wide_cooldown(): void
    {
        [$owner, $first, $second] = $this->business('owner@example.test');
        [$otherOwner] = $this->business('other@example.test');
        $buyer = $this->account('buyer@example.test');

        Sanctum::actingAs($buyer);
        $this->getJson('/api/manager-discovery?code='.$first->farmBusiness->referral_code)
            ->assertOk()->assertJsonCount(2, 'data')->assertJsonMissingPath('data.0.farm_business.referral_code');
        $firstApplication = $this->postJson('/api/role-applications/manager', ['branch_id' => $first->id])
            ->assertCreated()->json('data.id');
        $this->postJson('/api/role-applications/manager', ['branch_id' => $first->id])->assertConflict();

        Sanctum::actingAs($otherOwner);
        $this->patchJson("/api/branches/{$first->id}/manager-applications/{$firstApplication}", ['status' => 'approved'])
            ->assertForbidden();

        Sanctum::actingAs($owner);
        $this->patchJson("/api/branches/{$first->id}/manager-applications/{$firstApplication}", ['status' => 'rejected'])
            ->assertOk()->assertJsonPath('data.status', 'rejected');

        Sanctum::actingAs($buyer);
        $this->postJson('/api/role-applications/manager', ['branch_id' => $second->id])->assertConflict();
        $this->travel(7)->days();
        $secondApplication = $this->postJson('/api/role-applications/manager', ['branch_id' => $second->id])
            ->assertCreated()->json('data.id');

        Sanctum::actingAs($owner);
        $this->patchJson("/api/branches/{$second->id}/manager-applications/{$secondApplication}", ['status' => 'approved'])
            ->assertOk();
        $this->assertSame('buyer', $buyer->fresh()->role);
        $this->assertSame($buyer->id, $second->fresh()->manager_id);
        $this->assertDatabaseHas('branch_manager_events', ['branch_id' => $second->id, 'actor_id' => $owner->id, 'event' => 'assigned']);

        Sanctum::actingAs($buyer);
        $this->getJson("/api/branches/{$second->id}")->assertOk();
        $this->getJson("/api/branches/{$first->id}")->assertForbidden();
        $this->postJson('/api/role-applications/manager', ['branch_id' => $first->id])->assertConflict();

        Sanctum::actingAs($owner);
        $this->deleteJson("/api/branches/{$second->id}/manager-assignment")->assertNoContent();
        Sanctum::actingAs($buyer);
        $this->getJson("/api/branches/{$second->id}")->assertForbidden();
    }

    public function test_invitation_is_email_bound_expires_and_cannot_be_reused(): void
    {
        [$owner, $first, $second] = $this->business('owner@example.test');
        $candidate = $this->account('candidate@example.test');
        $other = $this->account('different@example.test');

        Sanctum::actingAs($owner);
        $code = $this->postJson("/api/branches/{$first->id}/manager-invitations", ['email' => $candidate->email])
            ->assertCreated()->json('code');
        $expiringCode = $this->postJson("/api/branches/{$second->id}/manager-invitations", ['email' => $other->email])
            ->assertCreated()->json('code');
        $this->assertDatabaseMissing('manager_invitations', ['token_hash' => $code]);
        $this->assertDatabaseHas('manager_invitations', ['token_hash' => hash('sha256', $code)]);

        Sanctum::actingAs($other);
        $this->postJson('/api/manager-invitations/accept', ['code' => $code])->assertForbidden();

        Sanctum::actingAs($candidate);
        $this->postJson('/api/manager-invitations/accept', ['code' => $code])->assertOk();
        $this->postJson('/api/manager-invitations/accept', ['code' => $code])->assertConflict();

        $this->travel(7)->days();
        Sanctum::actingAs($other);
        $this->postJson('/api/manager-invitations/accept', ['code' => $expiringCode])->assertConflict();
        $this->assertNull($second->fresh()->manager_id);
    }

    public function test_solo_owner_can_create_branch_cycle_worker_expense_and_stock_with_isolation(): void
    {
        [$owner, $first, $second] = $this->business('owner@example.test');
        [$otherOwner] = $this->business('other@example.test');
        $crop = Crop::create(['crop_name' => 'Mango']);

        Sanctum::actingAs($owner);
        $cycle = $this->postJson('/api/cycles', [
            'branch_id' => $first->id, 'crop_id' => $crop->id, 'farmer_id' => $owner->id,
            'starting_date' => '2026-08-01', 'end_date' => '2026-11-01',
        ])->assertCreated()->assertJsonPath('branch_id', $first->id)->json('id');
        $worker = $this->postJson('/api/workers', [
            'branch_id' => $first->id, 'first_name' => 'Ana', 'middle_name' => 'D', 'last_name' => 'Reyes',
        ])->assertCreated()->json('id');
        $this->postJson('/api/expenses', [
            'cycle_id' => $cycle, 'amount' => 500, 'worker_id' => $worker,
        ])->assertCreated();
        $stock = $this->postJson('/api/stocks', [
            'cycle_id' => $cycle, 'quantity_harvested_kg' => 20, 'quality_grade' => 'Good',
        ])->assertCreated()->json('id');
        $this->postJson('/api/listings', [
            'stock_id' => $stock, 'quantity_kg' => 10, 'asking_price_per_kg' => 100,
        ])->assertForbidden();
        $owner->sellerApplication()->create(['status' => 'approved']);
        Sanctum::actingAs($owner->fresh());
        $listing = $this->postJson('/api/listings', [
            'stock_id' => $stock, 'quantity_kg' => 10, 'asking_price_per_kg' => 100,
            'minimum_bid_per_kg' => 90,
        ])->assertCreated()->assertJsonPath('minimum_bid_per_kg', '90.00')->json('id');

        $this->getJson('/api/workers?branch_id='.$second->id)->assertOk()->assertJsonCount(0);
        $this->getJson('/api/expenses?branch_id='.$first->id)->assertOk()->assertJsonCount(1);
        $this->assertSame(10.0, (float) \App\Models\Stock::findOrFail($stock)->quantity_remaining_kg);

        Sanctum::actingAs($otherOwner);
        $this->getJson("/api/cycles/{$cycle}")->assertNotFound();
        $this->getJson('/api/expenses?branch_id='.$first->id)->assertNotFound();
        $this->getJson("/api/workers/{$worker}?branch_id={$first->id}")->assertNotFound();

        $buyer = $this->account('bidding@example.test');
        Sanctum::actingAs($buyer);
        $this->postJson('/api/offers', ['listing_id' => $listing, 'offered_price_per_kg' => 89.99])
            ->assertUnprocessable()->assertJsonValidationErrors('offered_price_per_kg');
        $offer = $this->postJson('/api/offers', ['listing_id' => $listing, 'offered_price_per_kg' => 90])
            ->assertCreated()->json('id');

        Sanctum::actingAs($owner->fresh());
        $deal = $this->postJson('/api/deals', ['offer_id' => $offer])->assertCreated()->json('id');
        $this->patchJson("/api/deals/{$deal}", ['status' => 'completed'])->assertConflict();
        $this->getJson('/api/listings?status=available')->assertOk()->assertJsonCount(0);
        Sanctum::actingAs($buyer);
        $payment = $this->postJson('/api/payments', [
            'deal_id_local_id' => $deal, 'amount' => 900, 'payment_type' => 'Full payment',
        ])->assertCreated()->assertJsonPath('payment_status', 'pending_confirmation')->json('id');
        $this->patchJson("/api/payments/{$payment}/confirm-receipt")->assertForbidden();
        $this->postJson('/api/deal-inspections', ['deal_id' => $deal, 'accepted' => true])->assertCreated();
        $this->patchJson("/api/deals/{$deal}", ['status' => 'inspected'])->assertOk();
        $this->patchJson("/api/deals/{$deal}", ['status' => 'completed'])->assertConflict();

        $owner->sellerApplication()->update(['status' => 'revoked']);
        Sanctum::actingAs($owner->fresh());
        $this->patchJson("/api/payments/{$payment}/confirm-receipt")->assertOk()->assertJsonPath('payment_status', 'recorded');
        $this->patchJson("/api/deals/{$deal}", ['status' => 'completed'])->assertOk()->assertJsonPath('status', 'completed');
    }

    public function test_upcoming_interest_is_advisory_and_closes_when_stock_is_published(): void
    {
        [$owner, $branch] = $this->business('owner@example.test');
        $buyer = $this->account('buyer@example.test');
        $crop = Crop::create(['crop_name' => 'Mango']);
        $owner->sellerApplication()->create(['status' => 'approved']);
        Sanctum::actingAs($owner);
        $cycle = $this->postJson('/api/cycles', [
            'branch_id' => $branch->id, 'crop_id' => $crop->id, 'farmer_id' => $owner->id,
            'starting_date' => now()->toDateString(), 'end_date' => now()->addDays(30)->toDateString(),
        ])->assertCreated()->json('id');
        $forecast = $this->postJson('/api/harvest-forecasts', [
            'cycle_id' => $cycle, 'quantity_kg' => 20, 'expected_harvest_on' => now()->addDays(30)->toDateString(),
        ])->assertCreated()->json('id');
        Sanctum::actingAs($buyer);
        $this->postJson("/api/listings/{$forecast}/interest")->assertOk();
        $this->postJson("/api/listings/{$forecast}/interest")->assertOk();
        $this->assertDatabaseCount('listing_interests', 1);
        $this->postJson('/api/offers', ['listing_id' => $forecast, 'offered_price_per_kg' => 100])->assertConflict();
        $this->assertDatabaseCount('offers', 0);

        Sanctum::actingAs($owner);
        $stock = $this->postJson('/api/stocks', ['cycle_id' => $cycle, 'quantity_harvested_kg' => 20])->assertCreated()->json('id');
        $this->postJson('/api/listings', ['stock_id' => $stock, 'quantity_kg' => 10, 'asking_price_per_kg' => 100])
            ->assertCreated();
        $this->assertDatabaseHas('listings', ['id' => $forecast, 'status' => 'completed']);
        $this->assertDatabaseHas('listing_interests', ['listing_id' => $forecast, 'buyer_id' => $buyer->id]);
    }

    private function account(string $email, string $role = 'buyer'): User
    {
        $user = User::create([
            'first_name' => 'Test', 'last_name' => 'Account', 'email' => $email,
            'password' => 'fixture-password', 'role' => $role, 'verification' => 'verified',
        ]);
        $user->forceFill(['email_verified_at' => now()])->save();

        return $user;
    }

    private function business(string $email): array
    {
        $owner = $this->account($email, 'business_owner');
        $business = FarmBusiness::create(['owner_user_id' => $owner->id, 'business_name' => 'Test Farm']);
        $first = Branch::create(['farm_business_id' => $business->id, 'owner_id' => $owner->id, 'name' => 'First Branch']);
        $second = Branch::create(['farm_business_id' => $business->id, 'owner_id' => $owner->id, 'name' => 'Second Branch']);

        return [$owner, $first, $second];
    }
}
