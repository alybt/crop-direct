<?php

namespace Tests\Feature;

use App\Models\Deal;
use App\Models\DealDelivery;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class SplitDeliveryTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->seed();
        $actor = \App\Models\User::where('email', 'admin@cropdirect.ph')->firstOrFail();
        \Laravel\Sanctum\Sanctum::actingAs($actor);
    }

    public function test_trips_can_be_scheduled_without_exceeding_the_deal_quantity(): void
    {
        $deal = Deal::firstOrFail();
        $deal->update(['status' => 'locked']);

        $first = $this->postJson('/api/deal-deliveries', [
            'deal_id' => $deal->id,
            'quantity_kg' => 600,
            'vehicle' => 'Truck A',
            'driver' => 'Juan',
            'status' => 'in_transit',
        ])->assertCreated()->assertJsonPath('trip_number', 1)->assertJsonPath('status', 'in_transit');

        $this->assertSame('in_transit', $deal->fresh()->status);

        $this->postJson('/api/deal-deliveries', [
            'deal_id' => $deal->id,
            'quantity_kg' => 400,
            'vehicle' => 'Truck B',
        ])->assertCreated()->assertJsonPath('trip_number', 2)->assertJsonPath('status', 'planned');

        $this->postJson('/api/deal-deliveries', [
            'deal_id' => $deal->id,
            'quantity_kg' => 100,
        ])->assertStatus(422)->assertJsonValidationErrors('quantity_kg');

        $this->assertSame(2, DealDelivery::where('deal_id', $deal->id)->count());
        $this->assertNotNull($first->json('departure_date'));
    }

    public function test_full_acceptance_of_all_trips_moves_the_deal_to_inspected(): void
    {
        $deal = Deal::firstOrFail();
        $deal->update(['status' => 'locked']);

        foreach ([600, 400] as $quantity) {
            $this->postJson('/api/deal-deliveries', [
                'deal_id' => $deal->id,
                'quantity_kg' => $quantity,
            ])->assertCreated();
        }

        $deliveries = DealDelivery::where('deal_id', $deal->id)->orderBy('trip_number')->get();
        $this->assertCount(2, $deliveries);

        foreach ($deliveries as $delivery) {
            $this->patchJson("/api/deal-deliveries/{$delivery->id}", [
                'status' => 'arrived',
            ])->assertOk()->assertJsonPath('status', 'arrived');

            $this->patchJson("/api/deal-deliveries/{$delivery->id}", [
                'status' => 'inspected',
                'inspection_status' => 'passed',
                'accepted' => true,
            ])->assertOk()
                ->assertJsonPath('status', 'inspected')
                ->assertJsonPath('accepted', true);
        }

        $this->assertSame('inspected', $deal->fresh()->status);
    }

    public function test_a_returned_trip_keeps_the_deal_open_for_resolution(): void
    {
        $deal = Deal::firstOrFail();
        $deal->update(['status' => 'locked']);

        $delivery = $this->postJson('/api/deal-deliveries', [
            'deal_id' => $deal->id,
            'quantity_kg' => 250,
            'status' => 'in_transit',
        ])->assertCreated();

        $this->patchJson("/api/deal-deliveries/{$delivery->json('id')}", [
            'status' => 'returned',
            'inspection_status' => 'failed',
            'accepted' => false,
            'reason' => 'Spoilage in this trip',
        ])->assertOk()
            ->assertJsonPath('status', 'returned')
            ->assertJsonPath('accepted', false)
            ->assertJsonPath('reason', 'Spoilage in this trip');

        $this->assertSame('checking', $deal->fresh()->status);
    }

    public function test_deal_detail_includes_its_delivery_trips(): void
    {
        $deal = Deal::firstOrFail();

        $this->postJson('/api/deal-deliveries', [
            'deal_id' => $deal->id,
            'quantity_kg' => 125,
            'vehicle' => 'Truck C',
        ])->assertCreated();

        $this->getJson("/api/deals/{$deal->id}")
            ->assertOk()
            ->assertJsonPath('deliveries.0.trip_number', 1)
            ->assertJsonPath('deliveries.0.quantity_kg', '125.00')
            ->assertJsonPath('deliveries.0.vehicle', 'Truck C');
    }
}
