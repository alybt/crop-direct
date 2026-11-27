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
            'crops' => [
                ['crop_id' => $crops[0]->id, 'quantity' => 25],
                ['crop_id' => $crops[1]->id, 'quantity' => 40],
            ],
        ])->assertCreated()->assertJsonCount(2, 'crops');

        $cycle = Cycle::findOrFail($response->json('id'));
        $this->assertSame(
            [$crops[0]->id => 25, $crops[1]->id => 40],
            $cycle->crops->pluck('pivot.quantity', 'pivot.crop_id')->sortKeys()->all(),
        );
        $this->assertSame(2, CycleCrop::where('cycle_id', $cycle->id)->count());
    }

    public function test_legacy_cycle_payload_still_creates_a_single_pivot_row(): void
    {
        $manager = User::where('email', 'manager@cropdirect.ph')->firstOrFail();
        $crop = Crop::firstOrFail();

        $this->postJson('/api/cycles', [
            'crop_id' => $crop->id,
            'farmer_id' => $manager->id,
            'tree_count' => 75,
        ])->assertCreated()
            ->assertJsonCount(1, 'crops')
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
            'crops' => [
                ['crop_id' => 999999, 'quantity' => 5],
            ],
        ])->assertStatus(422)->assertJsonValidationErrors('crops.0.crop_id');
    }
}
