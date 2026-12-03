<?php

namespace Tests\Feature;

use App\Models\Crop;
use App\Models\Cycle;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class ReferenceSchemaTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->seed();
        $actor = \App\Models\User::where('email', 'admin@cropdirect.ph')->firstOrFail();
        \Laravel\Sanctum\Sanctum::actingAs($actor);
    }

    public function test_cycle_stores_reference_planning_fields(): void
    {
        $manager = User::where('email', 'manager@cropdirect.ph')->firstOrFail();
        $crop = Crop::firstOrFail();

        $this->postJson('/api/cycles', [
            'crop_id' => $crop->id,
            'farmer_id' => $manager->id,
            'tree_count' => 115,
            'stage' => 'planning',
            'starting_date' => '2026-01-01',
            'end_date' => '2026-04-16',
        ])
            ->assertCreated()
            ->assertJsonPath('length_days', 106)
            ->assertJsonPath('stage', 'planning');

        $created = Cycle::where('tree_count', 115)->firstOrFail();
        $this->assertSame('2026-01-01', $created->starting_date->toDateString());
        $this->assertSame('2026-04-16', $created->end_date->toDateString());
    }

    public function test_expense_items_drive_the_legacy_amount_and_cycle_total(): void
    {
        $cycle = Cycle::firstOrFail();

        $this->postJson('/api/expenses', [
            'cycle_id' => $cycle->id,
            'stage' => 'flowering',
            'supplier_name' => 'Sibugay Local Supplier',
            'date' => '2026-01-05',
            'items' => [
                [
                    'category' => 'Inputs',
                    'description' => 'Medicine (sprays)',
                    'qty' => 2,
                    'unit_price' => 100,
                ],
                [
                    'category' => 'Materials',
                    'description' => 'Bagging paper',
                    'qty' => 1,
                    'unit_price' => 50,
                ],
            ],
        ])
            ->assertCreated()
            ->assertJsonPath('amount', '250.00')
            ->assertJsonCount(2, 'items');

        $this->assertDatabaseHas('expense_items', [
            'description' => 'Medicine (sprays)',
            'qty' => 2,
            'unit_price' => 100,
            'total_amount' => 200,
        ]);

        // 30,500 seeded puhunan + 250 from the new line items.
        $this->assertDatabaseHas('cycles', [
            'id' => $cycle->id,
            'total_puhunan' => 30750,
        ]);
    }

    public function test_cycle_metrics_can_be_recalculated(): void
    {
        $cycle = Cycle::firstOrFail();

        $this->postJson("/api/cycle-metrics/recalculate/{$cycle->id}")
            ->assertOk()
            ->assertJsonPath('cost_per_tree', '381.25')
            ->assertJsonPath('cost_per_kg', '3.18');

        $this->assertDatabaseHas('cycle_metrics', ['cycle_id' => $cycle->id]);
    }

    public function test_default_profit_shares_can_be_initialized(): void
    {
        $manager = User::where('email', 'manager@cropdirect.ph')->firstOrFail();
        $crop = Crop::firstOrFail();

        $cycle = Cycle::create([
            'crop_id' => $crop->id,
            'farmer_id' => $manager->id,
            'tree_count' => 10,
            'stage' => 'planning',
        ]);

        $this->postJson("/api/cycle-profit-shares/initialize/{$cycle->id}")
            ->assertCreated()
            ->assertJsonCount(2);

        $this->assertDatabaseHas('cycle_profit_shares', [
            'cycle_id' => $cycle->id,
            'stakeholder_role' => 'Tree owner',
            'percentage' => 20,
        ]);
        $this->assertDatabaseHas('cycle_profit_shares', [
            'cycle_id' => $cycle->id,
            'stakeholder_role' => 'Spray team + financier (combined)',
            'percentage' => 80,
        ]);
    }

    public function test_profit_share_edits_record_before_after_values_and_editor(): void
    {
        $cycle = Cycle::firstOrFail();
        $share = $cycle->profitShares()->create([
            'stakeholder_role' => 'Tree owner',
            'share_count' => 1,
            'percentage' => 20,
            'description' => 'Original split',
        ]);
        $admin = User::where('email', 'admin@cropdirect.ph')->firstOrFail();

        $this->patchJson("/api/cycle-profit-shares/{$share->id}", [
            'percentage' => 25,
            'description' => 'Updated split',
        ])->assertOk()
            ->assertJsonPath('percentage', '25.00')
            ->assertJsonPath('description', 'Updated split');

        $history = \Illuminate\Support\Facades\DB::table('cycle_profit_share_edits')
            ->where('cycle_profit_share_id', $share->id)
            ->first();

        $this->assertNotNull($history);
        $this->assertSame($admin->id, $history->edited_by);
        $this->assertSame(
            ['stakeholder_role' => 'Tree owner', 'share_count' => 1, 'percentage' => '20.00', 'description' => 'Original split'],
            json_decode($history->old_values, true),
        );
        $this->assertSame(
            ['stakeholder_role' => 'Tree owner', 'share_count' => 1, 'percentage' => '25.00', 'description' => 'Updated split'],
            json_decode($history->new_values, true),
        );

        $this->getJson('/api/cycle-profit-share-edits?cycle_ids[]='.$cycle->id)
            ->assertOk()
            ->assertJsonCount(1)
            ->assertJsonPath('0.editor.id', $admin->id);
    }

    public function test_deleting_a_profit_share_records_it_in_history(): void
    {
        $cycle = Cycle::firstOrFail();
        $share = $cycle->profitShares()->create([
            'stakeholder_role' => 'Tree owner',
            'share_count' => 1,
            'percentage' => 20,
            'description' => 'Original split',
        ]);
        $admin = User::where('email', 'admin@cropdirect.ph')->firstOrFail();

        $this->deleteJson("/api/cycle-profit-shares/{$share->id}")
            ->assertNoContent();

        $history = \Illuminate\Support\Facades\DB::table('cycle_profit_share_edits')
            ->where('cycle_id', $cycle->id)
            ->first();

        $this->assertNotNull($history);
        $this->assertSame($admin->id, $history->edited_by);
        $this->assertNull($history->cycle_profit_share_id);
        $this->assertSame(['deleted' => true], json_decode($history->new_values, true));
    }

    public function test_payments_only_accept_real_deals(): void
    {
        $this->postJson('/api/payments', [
            'deal_id_local_id' => 999999,
            'amount' => 100,
        ])->assertStatus(422);
    }
}
