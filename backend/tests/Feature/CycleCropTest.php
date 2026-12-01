<?php

namespace Tests\Feature;

use App\Models\Crop;
use App\Models\Cycle;
use App\Models\CycleCrop;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class CycleCropTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->seed();
        $actor = \App\Models\User::where('email', 'admin@cropdirect.ph')->firstOrFail();
        \Laravel\Sanctum\Sanctum::actingAs($actor);
    }

    public function test_seeded_cycles_expose_one_pivot_quantity_per_crop(): void
    {
        $cycle = Cycle::whereNotNull('tree_count')->firstOrFail();

        $this->assertDatabaseHas('cycle_crop', [
            'cycle_id' => $cycle->id,
            'crop_id' => $cycle->crop_id,
            'quantity' => $cycle->tree_count,
        ]);

        $this->getJson("/api/cycles/{$cycle->id}")
            ->assertOk()
            ->assertJsonCount(1, 'crops')
            ->assertJsonPath('crops.0.pivot.crop_id', $cycle->crop_id)
            ->assertJsonPath('crops.0.pivot.quantity', $cycle->tree_count);
    }

    public function test_cycle_can_store_several_crops_with_their_own_quantities(): void
    {
        $manager = User::where('email', 'manager@cropdirect.ph')->firstOrFail();
        $crops = Crop::limit(2)->get();

        $response = $this->postJson('/api/cycles', [
            'crop_id' => $crops[0]->id,
            'farmer_id' => $manager->id,
            'tree_count' => 10,
            'starting_date' => '2026-11-28',
            'end_date' => '2026-12-28',
            'crops' => [
                ['crop_id' => $crops[0]->id, 'quantity' => 25],
                ['crop_id' => $crops[1]->id, 'quantity' => 40],
            ],
        ])->assertCreated()->assertJsonCount(2, 'crops')->assertJsonPath('length_days', 31);

        $cycle = Cycle::findOrFail($response->json('id'));
        $this->assertSame(
            [$crops[0]->id => 25, $crops[1]->id => 40],
            $cycle->crops->pluck('pivot.quantity', 'pivot.crop_id')->sortKeys()->all(),
        );
        $this->assertSame(2, CycleCrop::where('cycle_id', $cycle->id)->count());
    }

    public function test_crop_filter_finds_cycles_from_the_pivot_relation(): void
    {
        $manager = User::where('email', 'manager@cropdirect.ph')->firstOrFail();
        $crops = Crop::limit(2)->get();

        $created = $this->postJson('/api/cycles', [
            'crop_id' => $crops[0]->id,
            'farmer_id' => $manager->id,
            'starting_date' => '2026-12-01',
            'end_date' => '2026-12-31',
            'crops' => [
                ['crop_id' => $crops[0]->id, 'quantity' => 10],
                ['crop_id' => $crops[1]->id, 'quantity' => 20],
            ],
        ])->assertCreated();

        $this->getJson("/api/cycles?crop_id={$crops[1]->id}")
            ->assertOk()
            ->assertJsonFragment(['id' => $created->json('id')]);
    }

    public function test_legacy_cycle_payload_still_creates_a_single_pivot_row(): void
    {
        $manager = User::where('email', 'manager@cropdirect.ph')->firstOrFail();
        $crop = Crop::firstOrFail();

        $this->postJson('/api/cycles', [
            'crop_id' => $crop->id,
            'farmer_id' => $manager->id,
            'tree_count' => 75,
            'date_from' => '2026-11-28',
            'date_to' => '2026-11-28',
        ])->assertCreated()
            ->assertJsonCount(1, 'crops')
            ->assertJsonPath('length_days', 1)
            ->assertJsonPath('crops.0.pivot.quantity', 75);

        $this->assertDatabaseHas('cycle_crop', [
            'crop_id' => $crop->id,
            'quantity' => 75,
        ]);
    }

    public function test_updating_the_legacy_count_keeps_other_crop_rows(): void
    {
        $manager = User::where('email', 'manager@cropdirect.ph')->firstOrFail();
        $crops = Crop::limit(2)->get();

        $created = $this->postJson('/api/cycles', [
            'crop_id' => $crops[0]->id,
            'farmer_id' => $manager->id,
            'tree_count' => 10,
            'starting_date' => '2026-11-28',
            'end_date' => '2026-11-30',
            'crops' => [
                ['crop_id' => $crops[0]->id, 'quantity' => 10],
                ['crop_id' => $crops[1]->id, 'quantity' => 20],
            ],
        ])->assertCreated();

        $cycleId = $created->json('id');
        $this->patchJson("/api/cycles/{$cycleId}", ['tree_count' => 35])
            ->assertOk()
            ->assertJsonCount(2, 'crops');

        $cycle = Cycle::findOrFail($cycleId);
        $this->assertSame(35, $cycle->crops->firstWhere('id', $crops[0]->id)->pivot->quantity);
        $this->assertSame(20, $cycle->crops->firstWhere('id', $crops[1]->id)->pivot->quantity);
    }

    public function test_invalid_crop_quantities_are_rejected(): void
    {
        $manager = User::where('email', 'manager@cropdirect.ph')->firstOrFail();
        $crop = Crop::firstOrFail();

        $this->postJson('/api/cycles', [
            'crop_id' => $crop->id,
            'farmer_id' => $manager->id,
            'starting_date' => '2026-11-28',
            'end_date' => '2026-11-30',
            'crops' => [
                ['crop_id' => 999999, 'quantity' => 5],
            ],
        ])->assertStatus(422)->assertJsonValidationErrors('crops.0.crop_id');
    }

    public function test_creation_requires_real_calendar_dates_in_chronological_order(): void
    {
        $cycle = Cycle::firstOrFail();
        $path = '/api/cycles';
        $payload = ['crop_id' => $cycle->crop_id, 'farmer_id' => $cycle->farmer_id];
        $count = Cycle::count();

        $this->postJson($path, $payload)->assertUnprocessable()
            ->assertJsonValidationErrors(['starting_date', 'end_date']);
        $this->postJson($path, $payload + ['starting_date' => '', 'end_date' => '2026-11-28'])
            ->assertUnprocessable()->assertJsonValidationErrors('starting_date');
        $this->postJson($path, $payload + ['starting_date' => '2026-11-28', 'end_date' => ''])
            ->assertUnprocessable()->assertJsonValidationErrors('end_date');
        $this->postJson($path, $payload + ['starting_date' => '2027-02-29', 'end_date' => '2027-03-01'])
            ->assertUnprocessable()->assertJsonValidationErrors('starting_date');
        $this->postJson($path, $payload + ['starting_date' => '2026-11-28', 'end_date' => '2026-11-17'])
            ->assertUnprocessable()->assertJsonPath(
                'errors.end_date.0', 'Planned cycle end date must be on or after the planned cycle start date.'
            );
        $this->postJson($path, $payload + [
            'starting_date' => '2026-11-28', 'date_from' => '2026-11-27', 'end_date' => '2026-11-30',
        ])->assertUnprocessable()->assertJsonValidationErrors('date_from');
        $this->assertSame($count, Cycle::count());
    }

    public function test_schedule_uses_inclusive_days_across_years_and_leap_days_and_persists_changes(): void
    {
        $legacy = Cycle::firstOrFail();
        $payload = ['crop_id' => $legacy->crop_id, 'farmer_id' => $legacy->farmer_id];
        $created = $this->postJson('/api/cycles', $payload + [
            'starting_date' => '2027-12-31', 'date_to' => '2028-03-01', 'length_days' => 1,
        ])->assertCreated()->assertJsonPath('length_days', 62);
        $path = '/api/cycles/'.$created->json('id');

        $this->patchJson($path, ['date_from' => '2028-03-02'])
            ->assertUnprocessable()->assertJsonValidationErrors('end_date');
        $this->getJson($path)->assertOk()->assertJsonPath('length_days', 62);
        $this->patchJson($path, ['date_from' => '2028-02-28', 'length_days' => 0])
            ->assertOk()->assertJsonPath('length_days', 3);
        $this->getJson($path)->assertOk()->assertJsonPath('length_days', 3);
        $saved = Cycle::findOrFail($created->json('id'));
        $this->assertSame('2028-02-28', $saved->starting_date->toDateString());
        $this->assertSame('2028-02-28', $saved->date_from->toDateString());
        $this->assertSame('2028-03-01', $saved->end_date->toDateString());
        $this->assertSame('2028-03-01', $saved->date_to->toDateString());
        $this->assertSame(3, $saved->length_days);

        $this->patchJson("/api/cycles/{$legacy->id}", ['target_profit' => 100])->assertOk();
        $this->assertSame($legacy->length_days, $legacy->fresh()->length_days);
    }
}
