<?php

namespace Tests\Feature;

use App\Models\Deal;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class DealResolutionTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->seed();
        $actor = \App\Models\User::where('email', 'admin@cropdirect.ph')->firstOrFail();
        \Laravel\Sanctum\Sanctum::actingAs($actor);
    }

    public function test_a_deal_can_be_cancelled_with_a_recorded_reason(): void
    {
        $deal = Deal::firstOrFail();
        $reason = 'Buyer withdrew after the delivery terms could not be agreed.';

        $this->postJson("/api/deals/{$deal->id}/resolve", [
            'action' => 'cancel',
            'reason' => $reason,
        ])
            ->assertOk()
            ->assertJsonPath('status', 'cancelled')
            ->assertJsonPath('cancellation_reason', $reason);

        $this->assertDatabaseHas('deals', [
            'id' => $deal->id,
            'status' => 'cancelled',
            'cancellation_reason' => $reason,
        ]);
    }

    public function test_cancelling_requires_a_reason(): void
    {
        $deal = Deal::firstOrFail();

        $this->postJson("/api/deals/{$deal->id}/resolve", [
            'action' => 'cancel',
            'reason' => '   ',
        ])
            ->assertStatus(422)
            ->assertJsonValidationErrors('reason');
    }

    public function test_rejected_goods_can_be_resolved_by_lowering_the_price(): void
    {
        $deal = Deal::firstOrFail();
        $reason = 'Moisture above the agreed grade; buyer accepted a lower grade price.';

        $this->postJson("/api/deals/{$deal->id}/resolve", [
            'action' => 'lower_price',
            'reason' => $reason,
            'revised_price_per_kg' => 54.50,
            'record_inspection' => true,
            'arrival_date' => '2026-11-20',
            'inspection_status' => 'failed',
            'accepted' => false,
        ])
            ->assertOk()
            ->assertJsonPath('status', 'discount_pending');

        $this->assertDatabaseHas('deals', [
            'id' => $deal->id,
            'status' => 'discount_pending',
            'agreed_price_per_kg' => 54.50,
            'agree_price_per_kg' => 54.50,
        ]);

        $this->assertDatabaseHas('adjustments', [
            'deal_id' => $deal->id,
            'original_price' => 57.00,
            'revised_price' => 54.50,
            'reason' => $reason,
        ]);

        $this->assertDatabaseHas('deal_inspections', [
            'deal_id' => $deal->id,
            'inspection_status' => 'failed',
            'accepted' => false,
            'status' => 'rejected',
            'reason' => $reason,
        ]);
    }

    public function test_a_whole_lot_can_be_rejected_and_returned(): void
    {
        $deal = Deal::firstOrFail();
        $reason = 'Severe spoilage across the delivery; buyer refused the whole lot.';

        $this->postJson("/api/deals/{$deal->id}/resolve", [
            'action' => 'return_lot',
            'reason' => $reason,
            'arrival_date' => '2026-11-24',
        ])
            ->assertOk()
            ->assertJsonPath('status', 'returned')
            ->assertJsonPath('return_reason', $reason);

        $this->assertDatabaseHas('deals', [
            'id' => $deal->id,
            'status' => 'returned',
            'return_reason' => $reason,
        ]);

        $this->assertDatabaseHas('deal_inspections', [
            'deal_id' => $deal->id,
            'inspection_status' => 'failed',
            'accepted' => false,
            'status' => 'returned',
            'reason' => $reason,
        ]);

        // A refused lot makes the downpayment refundable, just like a cancellation.
        $this->postJson("/api/deals/{$deal->id}/request-refund", [
            'reason' => $reason,
        ])
            ->assertStatus(201)
            ->assertJsonPath('status', 'requested');
    }

    public function test_returning_a_lot_requires_a_reason(): void
    {
        $deal = Deal::firstOrFail();

        $this->postJson("/api/deals/{$deal->id}/resolve", [
            'action' => 'return_lot',
            'reason' => '  ',
        ])
            ->assertStatus(422)
            ->assertJsonValidationErrors('reason');
    }

    public function test_a_lower_price_must_be_below_the_current_price(): void
    {
        $deal = Deal::firstOrFail();

        $this->postJson("/api/deals/{$deal->id}/resolve", [
            'action' => 'lower_price',
            'reason' => 'Buyer asked for a small concession.',
            'revised_price_per_kg' => 57.00,
        ])
            ->assertStatus(422)
            ->assertJsonValidationErrors('revised_price_per_kg');

        $this->postJson("/api/deals/{$deal->id}/resolve", [
            'action' => 'lower_price',
            'reason' => 'Buyer asked for a small concession.',
        ])
            ->assertStatus(422)
            ->assertJsonValidationErrors('revised_price_per_kg');
    }
}
