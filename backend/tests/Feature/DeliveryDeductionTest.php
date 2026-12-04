<?php

namespace Tests\Feature;

use App\Models\Deal;
use App\Models\DealDelivery;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class DeliveryDeductionTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->seed();
        \Laravel\Sanctum\Sanctum::actingAs(\App\Models\User::where('role', 'admin')->firstOrFail());
    }

    public function test_sira_and_kulang_are_deducted_and_the_bill_is_recomputed(): void
    {
        $deal = Deal::firstOrFail();
        $deal->update(['status' => 'locked']);

        $delivery = $this->postJson('/api/deal-deliveries', [
            'deal_id' => $deal->id,
            'quantity_kg' => 400,
            'status' => 'arrived',
        ])->assertCreated();

        $this->patchJson("/api/deal-deliveries/{$delivery->json('id')}", [
            'status' => 'inspected',
            'inspection_status' => 'partial',
            'accepted' => true,
            'damaged_kg' => 25,
            'missing_kg' => 75,
            'deduction_reason' => 'Bruised and short upon arrival',
        ])->assertOk()
            ->assertJsonPath('damaged_kg', '25.00')
            ->assertJsonPath('missing_kg', '75.00')
            ->assertJsonPath('accepted', true);

        $deal->refresh();
        $this->assertSame('inspected', $deal->status);
        $this->assertSame(300.0, $deal->billable_kg);
        $this->assertSame(100.0, $deal->deducted_kg);
        $this->assertSame(17100.0, $deal->bill_total);
        $this->assertSame(17100.0, $deal->grossValue());

        $this->getJson("/api/deals/{$deal->id}")
            ->assertOk()
            ->assertJsonPath('billable_kg', 300)
            ->assertJsonPath('deducted_kg', 100)
            ->assertJsonPath('bill_total', 17100)
            ->assertJsonPath('deliveries.0.damaged_kg', '25.00');
    }

    public function test_deductions_cannot_exceed_the_trip_quantity(): void
    {
        $deal = Deal::firstOrFail();
        $delivery = $this->postJson('/api/deal-deliveries', [
            'deal_id' => $deal->id,
            'quantity_kg' => 100,
        ])->assertCreated();

        $this->patchJson("/api/deal-deliveries/{$delivery->json('id')}", [
            'status' => 'inspected',
            'accepted' => true,
            'damaged_kg' => 80,
            'missing_kg' => 30,
        ])->assertStatus(422)->assertJsonValidationErrors('damaged_kg');

        $this->assertSame(0.0, (float) DealDelivery::findOrFail($delivery->json('id'))->damaged_kg);
    }

    public function test_a_shortfall_frees_capacity_for_a_replacement_delivery(): void
    {
        $deal = Deal::firstOrFail();
        $deal->update(['status' => 'locked']);

        $first = $this->postJson('/api/deal-deliveries', [
            'deal_id' => $deal->id,
            'quantity_kg' => 1000,
        ])->assertCreated();

        $this->patchJson("/api/deal-deliveries/{$first->json('id')}", [
            'status' => 'inspected',
            'inspection_status' => 'partial',
            'accepted' => true,
            'missing_kg' => 50,
        ])->assertOk();

        $this->assertSame(950.0, $deal->fresh()->billable_kg);

        // Only the 50 kg lost from the first trip can be scheduled again.
        $this->postJson('/api/deal-deliveries', [
            'deal_id' => $deal->id,
            'quantity_kg' => 100,
        ])->assertStatus(422)->assertJsonValidationErrors('quantity_kg');

        $replacement = $this->postJson('/api/deal-deliveries', [
            'deal_id' => $deal->id,
            'quantity_kg' => 50,
            'replaces_delivery_id' => $first->json('id'),
        ])->assertCreated()
            ->assertJsonPath('replaces_delivery_id', $first->json('id'))
            ->assertJsonPath('trip_number', 2);

        $this->patchJson("/api/deal-deliveries/{$replacement->json('id')}", [
            'status' => 'inspected',
            'inspection_status' => 'passed',
            'accepted' => true,
        ])->assertOk();

        $deal->refresh();
        $this->assertSame('inspected', $deal->status);
        $this->assertSame(1000.0, $deal->billable_kg);
        $this->assertSame(57000.0, $deal->grossValue());
    }

    public function test_a_returned_trip_no_longer_consumes_delivery_capacity(): void
    {
        $deal = Deal::firstOrFail();
        $delivery = $this->postJson('/api/deal-deliveries', [
            'deal_id' => $deal->id,
            'quantity_kg' => 400,
        ])->assertCreated();

        $this->patchJson("/api/deal-deliveries/{$delivery->json('id')}", [
            'status' => 'returned',
            'accepted' => false,
            'reason' => 'Whole trip spoiled',
        ])->assertOk();

        $this->postJson('/api/deal-deliveries', [
            'deal_id' => $deal->id,
            'quantity_kg' => 400,
            'replaces_delivery_id' => $delivery->json('id'),
        ])->assertCreated();

        // The returned trip bills nothing; the scheduled replacement restores
        // the expected 400 kg without exceeding the deal's capacity.
        $this->assertSame(400.0, $deal->fresh()->billable_kg);
    }

    public function test_whole_lot_inspection_deductions_reduce_the_bill(): void
    {
        $deal = Deal::firstOrFail();

        $this->postJson('/api/deal-inspections', [
            'deal_id' => $deal->id,
            'arrival_date' => now()->toDateString(),
            'inspection_status' => 'partial',
            'accepted' => true,
            'status' => 'approved',
            'damaged_kg' => 40,
            'missing_kg' => 60,
            'deduction_reason' => 'Sira and kulang on arrival',
        ])->assertCreated()
            ->assertJsonPath('damaged_kg', '40.00')
            ->assertJsonPath('missing_kg', '60.00');

        $deal->refresh();
        $this->assertSame(900.0, $deal->billable_kg);
        $this->assertSame(100.0, $deal->deducted_kg);
        $this->assertSame(51300.0, $deal->bill_total);
    }
}
