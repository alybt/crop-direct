<?php

namespace Tests\Feature;

use App\Models\Deal;
use App\Models\DealInstallment;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class DealInstallmentTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->seed();
        $actor = \App\Models\User::where('email', 'admin@cropdirect.ph')->firstOrFail();
        \Laravel\Sanctum\Sanctum::actingAs($actor);
    }

    public function test_unpaid_balance_is_recorded_as_an_installment_and_cannot_exceed_the_debt(): void
    {
        $deal = $this->dealWithFiftyThousandBalance();

        $this->postJson('/api/payments', [
            'deal_id_local_id' => $deal->id,
            'payment_type' => 'Downpayment',
            'amount' => 30000,
            'paid_in' => 'Cash',
        ])->assertCreated();

        $this->postJson('/api/deal-installments', [
            'deal_id' => $deal->id,
            'amount' => 20000,
            'label' => 'Balance',
            'due_date' => now()->addDays(15)->toDateString(),
        ])->assertCreated()
            ->assertJsonPath('installment_number', 1)
            ->assertJsonPath('label', 'Balance')
            ->assertJsonPath('status', 'pending')
            ->assertJsonPath('amount', '20000.00')
            ->assertJsonPath('paid_amount', '0.00');

        $this->postJson('/api/deal-installments', [
            'deal_id' => $deal->id,
            'amount' => 100,
        ])->assertStatus(422)->assertJsonValidationErrors('amount');

        $this->getJson("/api/deals/{$deal->id}")
            ->assertOk()
            ->assertJsonPath('installments.0.amount', '20000.00')
            ->assertJsonPath('installments.0.status', 'pending');
    }

    public function test_an_installment_can_be_paid_in_parts_and_then_closed(): void
    {
        $deal = $this->dealWithFiftyThousandBalance();

        $this->postJson('/api/payments', [
            'deal_id_local_id' => $deal->id,
            'payment_type' => 'Downpayment',
            'amount' => 30000,
            'paid_in' => 'Cash',
        ])->assertCreated();

        $installment = DealInstallment::create([
            'deal_id' => $deal->id,
            'installment_number' => 1,
            'label' => 'Balance',
            'amount' => 20000,
        ]);

        $firstPayment = $this->postJson('/api/payments', [
            'deal_id_local_id' => $deal->id,
            'payment_type' => 'Partial Payment',
            'amount' => 5000,
            'paid_in' => 'GCash',
        ])->assertCreated()->json('id');

        $this->patchJson("/api/deal-installments/{$installment->id}", [
            'paid_amount' => 5000,
            'payment_id' => $firstPayment,
        ])->assertOk()
            ->assertJsonPath('paid_amount', '5000.00')
            ->assertJsonPath('status', 'pending');

        $finalPayment = $this->postJson('/api/payments', [
            'deal_id_local_id' => $deal->id,
            'payment_type' => 'Final Payment',
            'amount' => 15000,
            'paid_in' => 'Bank Transfer',
        ])->assertCreated()->json('id');

        $this->patchJson("/api/deal-installments/{$installment->id}", [
            'paid_amount' => 20000,
            'status' => 'paid',
            'payment_id' => $finalPayment,
        ])->assertOk()
            ->assertJsonPath('paid_amount', '20000.00')
            ->assertJsonPath('status', 'paid')
            ->assertJsonPath('payment_id', $finalPayment);

        $this->deleteJson("/api/deal-installments/{$installment->id}")->assertStatus(409);
        $this->assertSame(50000.0, (float) $deal->fresh()->countablePaidAmount());
    }

    public function test_balance_collected_on_delivery_becomes_due_when_all_trips_are_accepted(): void
    {
        $deal = $this->dealWithFiftyThousandBalance();
        $deal->update(['collect_on_delivery' => true]);

        $installment = $this->postJson('/api/deal-installments', [
            'deal_id' => $deal->id,
            'amount' => 50000,
            'label' => 'Balance on delivery',
        ])->assertCreated()->json('id');

        $this->assertNull(DealInstallment::findOrFail($installment)->due_date);

        foreach ([600, 400] as $quantity) {
            $trip = $this->postJson('/api/deal-deliveries', [
                'deal_id' => $deal->id,
                'quantity_kg' => $quantity,
                'status' => 'in_transit',
            ])->assertCreated();

            $this->patchJson("/api/deal-deliveries/{$trip->json('id')}", [
                'status' => 'inspected',
                'inspection_status' => 'passed',
                'accepted' => true,
            ])->assertOk();
        }

        $this->assertSame('inspected', $deal->fresh()->status);
        $this->assertNotNull($deal->fresh()->due_date);
        $this->assertSame(now()->toDateString(), DealInstallment::findOrFail($installment)->due_date->toDateString());
    }

    public function test_an_overdue_installment_deadline_flags_the_deal(): void
    {
        $deal = $this->dealWithFiftyThousandBalance();

        $this->postJson('/api/payments', [
            'deal_id_local_id' => $deal->id,
            'payment_type' => 'Downpayment',
            'amount' => 30000,
            'paid_in' => 'Cash',
        ])->assertCreated();

        $this->postJson('/api/deal-installments', [
            'deal_id' => $deal->id,
            'amount' => 20000,
            'due_date' => now()->subDay()->toDateString(),
        ])->assertCreated();

        $this->getJson("/api/deals/{$deal->id}")
            ->assertOk()
            ->assertJsonPath('is_overdue', true);
    }

    private function dealWithFiftyThousandBalance(): Deal
    {
        $deal = Deal::firstOrFail();
        $deal->payments()->delete();
        $deal->installments()->delete();
        $deal->update([
            'agreed_price_per_kg' => 50,
            'agree_price_per_kg' => 50,
            'status' => 'locked',
            'due_date' => null,
            'collect_on_delivery' => false,
        ]);

        return $deal->fresh();
    }
}
