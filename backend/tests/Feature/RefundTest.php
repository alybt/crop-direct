<?php

namespace Tests\Feature;

use App\Models\Deal;
use App\Models\Refund;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class RefundTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->seed();
        $actor = \App\Models\User::where('email', 'admin@cropdirect.ph')->firstOrFail();
        \Laravel\Sanctum\Sanctum::actingAs($actor);
    }

    public function test_buyer_can_request_a_refund_after_cancellation(): void
    {
        $deal = $this->cancelDeal();
        $reason = 'Please refund the downpayment since the deal was cancelled before delivery.';

        $this->postJson("/api/deals/{$deal->id}/request-refund", [
            'reason' => $reason,
        ])
            ->assertCreated()
            ->assertJsonPath('status', 'requested')
            ->assertJsonPath('reason', $reason);

        $this->assertDatabaseHas('refunds', [
            'deal_id' => $deal->id,
            'status' => 'requested',
            'reason' => $reason,
        ]);
    }

    public function test_repeated_refund_requests_reuse_the_same_record(): void
    {
        $deal = $this->cancelDeal();

        $this->postJson("/api/deals/{$deal->id}/request-refund", ['reason' => 'First request'])
            ->assertCreated();
        $this->postJson("/api/deals/{$deal->id}/request-refund", ['reason' => 'Second request'])
            ->assertOk()
            ->assertJsonPath('reason', 'First request');

        $this->assertSame(1, Refund::where('deal_id', $deal->id)->count());
    }

    public function test_manager_can_record_the_downpayment_refund(): void
    {
        $deal = $this->cancelDeal();

        $this->postJson("/api/deals/{$deal->id}/request-refund", [
            'amount' => 56500,
            'reason' => 'Deal cancelled after inspection.',
        ])->assertCreated();

        $this->postJson("/api/deals/{$deal->id}/refund", [
            'amount' => 56500,
            'refunded_at' => '2026-11-18',
            'refund_note' => 'Refunded through GCash.',
        ])
            ->assertOk()
            ->assertJsonPath('status', 'refunded')
            ->assertJsonPath('refund_note', 'Refunded through GCash.');

        $this->assertDatabaseHas('refunds', [
            'deal_id' => $deal->id,
            'status' => 'refunded',
            'amount' => 56500,
            'reason' => 'Deal cancelled after inspection.',
            'refund_note' => 'Refunded through GCash.',
        ]);
    }

    public function test_refunds_are_only_available_after_cancellation(): void
    {
        $deal = Deal::firstOrFail();

        $this->postJson("/api/deals/{$deal->id}/request-refund", ['reason' => 'Too early'])
            ->assertStatus(422);

        $this->postJson("/api/deals/{$deal->id}/refund", ['amount' => 100])
            ->assertStatus(422);
    }

    public function test_recording_a_refund_requires_an_amount(): void
    {
        $deal = $this->cancelDeal();

        $this->postJson("/api/deals/{$deal->id}/refund", [
            'refund_note' => 'Forgot the amount.',
        ])
            ->assertStatus(422)
            ->assertJsonValidationErrors('amount');
    }

    private function cancelDeal(): Deal
    {
        $deal = Deal::firstOrFail();

        $this->postJson("/api/deals/{$deal->id}/resolve", [
            'action' => 'cancel',
            'reason' => 'Buyer withdrew after the delivery terms could not be agreed.',
        ])->assertOk();

        return $deal;
    }
}
