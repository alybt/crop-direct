<?php

namespace Tests\Feature;

use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class YieldForecastSettingsTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->seed();
    }

    public function test_forecast_settings_are_readable_without_admin_access(): void
    {
        $this->getJson('/api/yield-forecast-settings')
            ->assertOk()
            ->assertExactJson([
                'enabled' => true,
                'minimum_trend_records' => 3,
            ]);
    }

    public function test_admin_can_disable_forecasts_and_adjust_training_threshold(): void
    {
        $admin = User::where('email', 'admin@cropdirect.ph')->firstOrFail();
        Sanctum::actingAs($admin);

        $this->putJson('/api/yield-forecast-settings', [
            'enabled' => false,
            'minimum_trend_records' => 5,
        ])
            ->assertOk()
            ->assertExactJson([
                'enabled' => false,
                'minimum_trend_records' => 5,
            ]);

        $this->assertDatabaseHas('yield_forecast_settings', [
            'id' => 1,
            'enabled' => false,
            'minimum_trend_records' => 5,
        ]);
    }

    public function test_non_admin_cannot_change_forecast_settings(): void
    {
        $manager = User::where('email', 'manager@cropdirect.ph')->firstOrFail();
        Sanctum::actingAs($manager);

        $this->putJson('/api/yield-forecast-settings', [
            'enabled' => false,
            'minimum_trend_records' => 3,
        ])->assertForbidden();
    }

    public function test_trend_threshold_must_be_between_three_and_ten_records(): void
    {
        $admin = User::where('email', 'admin@cropdirect.ph')->firstOrFail();
        Sanctum::actingAs($admin);

        $this->putJson('/api/yield-forecast-settings', [
            'enabled' => true,
            'minimum_trend_records' => 2,
        ])->assertUnprocessable()
            ->assertJsonValidationErrors('minimum_trend_records');
    }
}
