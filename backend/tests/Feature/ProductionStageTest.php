<?php

namespace Tests\Feature;

use App\Models\Crop;
use App\Models\Cycle;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Testing\TestResponse;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class ProductionStageTest extends TestCase
{
    use RefreshDatabase;

    private Cycle $cycle;

    private User $manager;

    protected function migrateDatabases(): void
    {
        if (config('database.default') !== 'sqlite' || config('database.connections.sqlite.database') !== ':memory:') {
            throw new \RuntimeException('Production stage tests require in-memory SQLite.');
        }

        $this->artisan('migrate')->assertSuccessful();
    }

    protected function setUp(): void
    {
        parent::setUp();
        $this->travelTo(now('Asia/Manila')->setDate(2026, 11, 28)->startOfDay()->addMinutes(15));
        $this->seed();
        $this->manager = User::where('email', 'manager@cropdirect.ph')->firstOrFail();
        $this->manager->sellerApplication()->updateOrCreate([], ['status' => 'approved']);
        Sanctum::actingAs($this->manager);

        $this->cycle = Cycle::create([
            'crop_id' => Crop::create(['crop_name' => 'Test Sweet Potato'])->id,
            'farmer_id' => $this->manager->id,
            'stage' => 'planning',
            'status' => 'planning',
            'starting_date' => '2026-11-01',
            'end_date' => '2026-12-10',
            'total_puhunan' => 500,
        ]);
    }

    public function test_estimates_and_actuals_are_inclusive_and_persist_with_correction_history(): void
    {
        $this->start('planning', '2026-11-01', 10)->assertOk()
            ->assertJsonPath('expected_end_date', '2026-11-10')
            ->assertJsonPath('status', 'overdue')
            ->assertJsonPath('actual_end_date', null);
        $this->change('planning', 'schedule', [
            'start_date' => '2026-11-02', 'estimated_duration_days' => 10,
        ])->assertOk()->assertJsonPath('expected_end_date', '2026-11-11');
        $this->complete('planning', '2026-11-09')->assertOk()
            ->assertJsonPath('actual_duration_days', 8)
            ->assertJsonPath('schedule_variance_days', -2)
            ->assertJsonPath('status', 'completed');
        $this->change('planning', 'correct', [
            'start_date' => '2026-11-02', 'estimated_duration_days' => 10, 'actual_end_date' => '2026-11-11',
        ])->assertOk()->assertJsonPath('schedule_variance_days', 0);

        $this->getJson("/api/cycles/{$this->cycle->id}")->assertOk()
            ->assertJsonPath('production_stages.0.actual_end_date', '2026-11-11')
            ->assertJsonPath('production_stages.0.expected_end_date', '2026-11-11');
        $revisions = $this->cycle->productionStages()->firstOrFail()->revisions;
        $this->assertSame('2026-11-09', end($revisions)['actual_end_date']);
        $this->assertSame($this->manager->id, end($revisions)['changed_by']);
    }

    public function test_invalid_dates_transitions_and_cycle_status_bypass_are_rejected(): void
    {
        $this->start('flowering', '2026-11-10', 1)->assertUnprocessable()->assertJsonValidationErrors('start_date');
        $this->start('planning', '2026-11-01', 2.5)->assertUnprocessable()->assertJsonValidationErrors('estimated_duration_days');
        $this->start('planning', '2026-11-01', 0)->assertUnprocessable()->assertJsonValidationErrors('estimated_duration_days');
        $this->start('planning', '2026-11-29', 1)->assertUnprocessable()->assertJsonValidationErrors('start_date');
        $this->start('planning', '2026-11-08', 2)->assertOk();
        $this->start('planning', '2026-11-08', 2)->assertUnprocessable()->assertJsonValidationErrors('action');
        $this->complete('planning', '2026-11-07')->assertUnprocessable()->assertJsonValidationErrors('actual_end_date');
        $this->complete('planning', '2026-11-29')->assertUnprocessable()->assertJsonValidationErrors('actual_end_date');
        $this->complete('planning', '2026-11-10')->assertOk()->assertJsonPath('schedule_variance_days', 1);
        $this->start('flowering', '2026-11-09', 1)->assertUnprocessable()->assertJsonValidationErrors('start_date');
        $this->start('flowering', '2026-11-10', 19)->assertOk()
            ->assertJsonPath('expected_end_date', '2026-11-28')
            ->assertJsonPath('status', 'in_progress');
        $this->change('planning', 'correct', [
            'start_date' => '2026-11-08', 'estimated_duration_days' => 2, 'actual_end_date' => '2026-11-11',
        ])->assertUnprocessable()->assertJsonValidationErrors('actual_end_date');
        $this->patchJson("/api/cycles/{$this->cycle->id}", ['status' => 'ended'])
            ->assertUnprocessable()->assertJsonValidationErrors('status');
        $this->change('flowering', 'complete')->assertOk()->assertJsonPath('actual_end_date', '2026-11-28');
    }

    public function test_harvest_completion_uses_the_final_date_and_preserves_expenses_and_stock(): void
    {
        $this->cycle->update(['end_date' => '2026-11-12']);
        $expense = $this->cycle->expenses()->create(['amount' => 500, 'stage' => 'planning']);

        foreach (['planning', 'flowering', 'fruit_development'] as $stage) {
            $this->start($stage, '2026-11-01', 1)->assertOk();
            $this->complete($stage, '2026-11-01')->assertOk();
        }
        $this->start('bagging', '2026-11-03', 4)->assertOk();
        $this->start('maintenance', '2026-11-04', 5)->assertOk();
        $this->complete('maintenance', '2026-11-10')->assertOk();
        $this->start('harvest', '2026-11-10', 1)->assertUnprocessable()->assertJsonValidationErrors('start_date');
        $this->complete('bagging', '2026-11-06')->assertOk();
        $this->start('harvest', '2026-11-10', 1)->assertOk()->assertJsonPath('status', 'overdue');
        $this->complete('harvest', '2026-11-13')->assertUnprocessable()->assertJsonValidationErrors('actual_end_date');
        $this->assertSame('ongoing', $this->cycle->fresh()->status);

        $stock = $this->cycle->stocks()->create([
            'quantity_harvested_kg' => 20, 'quantity_remaining_kg' => 15, 'quality_grade' => 'good',
        ]);
        $this->complete('harvest', '2026-11-13')->assertOk()
            ->assertJsonPath('actual_duration_days', 4)->assertJsonPath('schedule_variance_days', 3);
        $this->assertSame('ended', $this->cycle->fresh()->status);
        $this->assertSame('2026-11-12', $this->cycle->fresh()->end_date->toDateString());
        $this->assertSame('500.00', $this->cycle->fresh()->total_puhunan);
        $this->assertSame('500.00', $expense->fresh()->amount);
        $this->assertSame(1, $this->cycle->stocks()->count());
        $this->assertSame('15.00', $stock->fresh()->quantity_remaining_kg);
        $this->assertSame('good', $stock->fresh()->quality_grade);
    }

    public function test_legacy_cycle_dates_are_not_backfilled_and_sellers_cannot_edit_other_cycles(): void
    {
        $legacy = Cycle::where('farmer_id', $this->manager->id)->whereKeyNot($this->cycle->id)->firstOrFail();
        $legacy->update(['stage' => 'maintenance']);
        $this->getJson("/api/cycles/{$legacy->id}")->assertOk()->assertJsonCount(0, 'production_stages');
        $this->postJson("/api/cycles/{$legacy->id}/production-stages/maintenance", [
            'action' => 'start', 'start_date' => '2026-11-10', 'estimated_duration_days' => 30,
        ])->assertOk()->assertJsonPath('expected_end_date', '2026-12-09')->assertJsonPath('actual_end_date', null);

        $this->cycle->update(['farmer_id' => User::where('email', 'admin@cropdirect.ph')->value('id')]);
        $this->start('planning', '2026-11-01', 1)->assertNotFound();
        Sanctum::actingAs(User::where('email', 'buyer@cropdirect.ph')->firstOrFail());
        $this->start('planning', '2026-11-01', 1)->assertForbidden();

        $this->cycle->update(['farmer_id' => $this->manager->id]);
        DB::table('user_role_grants')->insertOrIgnore(['user_id' => $this->manager->id, 'role' => 'buyer']);
        Sanctum::actingAs($this->manager);
        $this->patchJson('/api/user/active-role', ['role' => 'buyer'])
            ->assertOk()->assertJsonPath('active_role', 'buyer');
        Sanctum::actingAs($this->manager->fresh());
        $this->start('planning', '2026-11-01', 1)->assertForbidden();
        $this->patchJson('/api/user/active-role', ['role' => 'manager'])
            ->assertOk()->assertJsonPath('active_role', 'manager');
        Sanctum::actingAs($this->manager->fresh());
        $this->start('planning', '2026-11-01', 1)->assertOk();
    }

    private function change(string $stage, string $action, array $dates = []): TestResponse
    {
        return $this->postJson("/api/cycles/{$this->cycle->id}/production-stages/{$stage}", ['action' => $action, ...$dates]);
    }

    private function start(string $stage, string $date, int|float $days): TestResponse
    {
        return $this->change($stage, 'start', ['start_date' => $date, 'estimated_duration_days' => $days]);
    }

    private function complete(string $stage, string $date): TestResponse
    {
        return $this->change($stage, 'complete', ['actual_end_date' => $date]);
    }
}
