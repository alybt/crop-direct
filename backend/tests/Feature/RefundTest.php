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

    public function test_manager_can_record_a_full_refund_of_everything_paid(): void
    {
        $deal = $this->cancelDeal();

        $this->postJson("/api/deals/{$deal->id}/refund", [
            'refund_type' => 'full',
            'refund_note' => 'Full refund after cancellation.',
        ])
            ->assertOk()
            ->assertJsonPath('refund_type', 'full')
            ->assertJsonPath('amount', '73300.00');

        $this->assertDatabaseHas('refunds', [
            'deal_id' => $deal->id,
            'status' => 'refunded',
            'refund_type' => 'full',
            'amount' => 73300,
        ]);
    }

    public function test_manager_can_record_preset_and_custom_percentage_refunds(): void
    {
        $cases = [
            ['percentage' => 50, 'stored' => '50.00', 'amount' => '36650.00'],
            ['percentage' => 70, 'stored' => '70.00', 'amount' => '51310.00'],
            ['percentage' => 33.5, 'stored' => '33.50', 'amount' => '24555.50'],
        ];

        foreach ($cases as $case) {
            $deal = $this->cancelDeal();

            $this->postJson("/api/deals/{$deal->id}/refund", [
                'refund_type' => 'percentage',
                'refund_percentage' => $case['percentage'],
            ])
                ->assertOk()
                ->assertJsonPath('refund_type', 'percentage')
                ->assertJsonPath('refund_percentage', $case['stored'])
                ->assertJsonPath('amount', $case['amount']);

            $this->assertDatabaseHas('refunds', [
                'deal_id' => $deal->id,
                'refund_type' => 'percentage',
                'amount' => $case['amount'],
            ]);
        }
    }

    public function test_manager_can_record_an_exact_amount_refund(): void
    {
        $deal = $this->cancelDeal();

        $this->postJson("/api/deals/{$deal->id}/refund", [
            'refund_type' => 'custom',
            'amount' => 12000,
            'refund_note' => 'Agreed partial refund.',
        ])
            ->assertOk()
            ->assertJsonPath('refund_type', 'custom')
            ->assertJsonPath('amount', '12000.00');

        $this->assertDatabaseHas('refunds', [
            'deal_id' => $deal->id,
            'refund_type' => 'custom',
            'amount' => 12000,
        ]);
    }

    public function test_buyer_can_request_a_percentage_refund(): void
    {
        $deal = $this->cancelDeal();

        $this->postJson("/api/deals/{$deal->id}/request-refund", [
            'refund_type' => 'percentage',
            'refund_percentage' => 50,
            'reason' => 'Half back because part of the lot was kept.',
        ])
            ->assertCreated()
            ->assertJsonPath('refund_type', 'percentage')
            ->assertJsonPath('amount', '36650.00');
    }

    public function test_invalid_refund_options_are_rejected(): void
    {
        $deal = $this->cancelDeal();

        $this->postJson("/api/deals/{$deal->id}/refund", [
            'refund_type' => 'percentage',
            'refund_percentage' => 150,
        ])
            ->assertStatus(422)
            ->assertJsonValidationErrors('refund_percentage');

        $this->postJson("/api/deals/{$deal->id}/refund", [
            'refund_type' => 'custom',
        ])
            ->assertStatus(422)
            ->assertJsonValidationErrors('amount');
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
