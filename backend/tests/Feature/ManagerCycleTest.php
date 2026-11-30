<?php

namespace Tests\Feature;

use App\Models\Crop;
use App\Models\Cycle;
use App\Models\CycleCalculator;
use App\Models\Expense;
use App\Models\Listing;
use App\Models\Stock;
use App\Models\User;
use App\Models\Worker;
use Database\Seeders\DatabaseSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class ManagerCycleTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->seed(DatabaseSeeder::class);
        $actor = \App\Models\User::where('email', 'manager@cropdirect.ph')->firstOrFail();
        $actor->sellerApplication()->updateOrCreate([], ['status' => 'approved']);
        \Laravel\Sanctum\Sanctum::actingAs($actor);
    }

    public function test_manager_can_create_mango_cycle_with_tree_count_and_expected_yield_without_upfront_profit(): void
    {
        $manager = User::where('email', 'manager@cropdirect.ph')->first();
        $this->assertNotNull($manager);

        // Focus exclusively on Mango Tree
        $mangoCrop = Crop::firstOrCreate(['crop_name' => 'Mango Tree']);

        $treeCount = 100; // 100 Mango trees
        $expectedYield = 12000.00; // ~120 kg/tree

        // 1. Create Cycle with tree count and dates, without upfront desired profit
        $cycle = Cycle::create([
            'crop_id' => $mangoCrop->id,
            'farmer_id' => $manager->id,
            'tree_count' => $treeCount,
            'total_puhunan' => 0.00,
            'status' => 'active',
            'target_profit' => 0.00,
            'date_from' => '2026-11-01',
            'date_to' => '2027-03-01',
        ]);

        $this->assertDatabaseHas('cycles', [
            'id' => $cycle->id,
            'crop_id' => $mangoCrop->id,
            'farmer_id' => $manager->id,
            'tree_count' => 100,
            'total_puhunan' => 0.00,
            'target_profit' => 0.00,
            'status' => 'active',
        ]);

        // 2. Expected yield recorded in CycleCalculator without upfront desired profit
        $calculator = CycleCalculator::create([
            'cycle_id' => $cycle->id,
            'desired_profit' => 0.00,
            'expected_yield_kg' => $expectedYield,
            'target_selling_price_per_kg' => null,
            'projected_roi_percentage' => 0.00,
            'created_at' => now(),
        ]);

        $this->assertDatabaseHas('cycle_calculators', [
            'cycle_id' => $cycle->id,
            'desired_profit' => 0.00,
            'expected_yield_kg' => 12000.00,
        ]);

        $freshCycle = Cycle::with(['crop', 'calculator'])->find($cycle->id);
        $this->assertEquals('Mango Tree', $freshCycle->crop->crop_name);
        $this->assertEquals(100, $freshCycle->tree_count);
        $this->assertEquals(120, $freshCycle->duration_days);
    }

    public function test_expenses_can_be_logged_for_different_things(): void
    {
        $manager = User::where('email', 'manager@cropdirect.ph')->first();
        $mangoCrop = Crop::firstOrCreate(['crop_name' => 'Mango Tree']);
        $worker = Worker::first();

        // Create a new cycle to test separate expense tracking
        $cycle = Cycle::create([
            'crop_id' => $mangoCrop->id,
            'farmer_id' => $manager->id,
            'tree_count' => 60,
            'total_puhunan' => 0.00,
            'status' => 'active',
            'date_from' => '2026-11-01',
            'date_to' => '2027-03-01',
        ]);

        // Log expenses for different things across the mango season
        $exp1 = Expense::create([
            'cycle_id' => $cycle->id,
            'category' => 'Flower Inducer & Foliar Stimulant',
            'worker_id' => null,
            'amount' => 12000.00,
            'expense_date' => '2026-11-05',
            'input_date' => now(),
        ]);

        $exp2 = Expense::create([
            'cycle_id' => $cycle->id,
            'category' => 'Fruit Bagging Materials & Labor',
            'worker_id' => $worker ? $worker->id : null,
            'amount' => 25000.00,
            'expense_date' => '2026-12-10',
            'input_date' => now(),
        ]);

        $exp3 = Expense::create([
            'cycle_id' => $cycle->id,
            'category' => 'Pest & Anthracnose Management',
            'worker_id' => null,
            'amount' => 15000.00,
            'expense_date' => '2027-01-15',
            'input_date' => now(),
        ]);

        $totalLogged = $cycle->fresh()->expenses()->sum('amount');
        $this->assertEquals(52000.00, (float)$totalLogged);
        $this->assertCount(3, $cycle->fresh()->expenses);
    }

    public function test_can_add_harvested_volume_per_grade_in_this_cycle(): void
    {
        $manager = User::where('email', 'manager@cropdirect.ph')->first();
        $cycle = Cycle::where('farmer_id', $manager->id)->first();

        // 1. Add Class A harvest
        $stockA = Stock::create([
            'cycle_id' => $cycle->id,
            'quantity_harvested_kg' => 4500.00,
            'quantity_remaining_kg' => 4500.00,
            'quality_grade' => 'Class A',
        ]);

        // 2. Add Class B harvest
        $stockB = Stock::create([
            'cycle_id' => $cycle->id,
            'quantity_harvested_kg' => 3200.00,
            'quantity_remaining_kg' => 3200.00,
            'quality_grade' => 'Class B',
        ]);

        // 3. Add Class C harvest
        $stockC = Stock::create([
            'cycle_id' => $cycle->id,
            'quantity_harvested_kg' => 1100.00,
            'quantity_remaining_kg' => 1100.00,
            'quality_grade' => 'Class C',
        ]);

        $cycle->status = 'harvested';
        $cycle->save();

        $fresh = $cycle->fresh();
        $this->assertEquals('harvested', $fresh->status);
        $this->assertEquals(4500.00, (float)$fresh->stocks()->where('quality_grade', 'Class A')->sum('quantity_harvested_kg'));
        $this->assertEquals(3200.00, (float)$fresh->stocks()->where('quality_grade', 'Class B')->sum('quantity_harvested_kg'));
        $this->assertEquals(1100.00, (float)$fresh->stocks()->where('quality_grade', 'Class C')->sum('quantity_harvested_kg'));
    }

    public function test_desired_profit_is_set_near_cycle_end_and_listing_is_created_based_on_cycle(): void
    {
        $manager = User::where('email', 'manager@cropdirect.ph')->first();
        $cycle = Cycle::where('farmer_id', $manager->id)->first();

        // Create harvest lot
        $stock = Stock::create([
            'cycle_id' => $cycle->id,
            'quantity_harvested_kg' => 2000.00,
            'quantity_remaining_kg' => 2000.00,
            'quality_grade' => 'Class A',
        ]);

        // Set desired profit near cycle end
        $totalExpenses = (float)$cycle->expenses()->sum('amount');
        if ($totalExpenses <= 0) {
            $totalExpenses = 30000.00;
        }

        $desiredProfit = 50000.00;
        $cycle->target_profit = $desiredProfit;
        $cycle->save();

        $volume = 2000.00;
        $recommendedPricePerKg = round(($totalExpenses + $desiredProfit) / $volume, 2);

        // Create listing based on this cycle
        $listing = Listing::create([
            'stock_id' => $stock->id,
            'quantity_kg' => 1500.00,
            'asking_price_per_kg' => $recommendedPricePerKg,
            'is_transportation_avail' => true,
            'status' => 'available',
        ]);

        $this->assertDatabaseHas('listings', [
            'id' => $listing->id,
            'stock_id' => $stock->id,
            'quantity_kg' => 1500.00,
            'status' => 'available',
        ]);

        $freshListing = Listing::with(['stock.cycle.crop'])->find($listing->id);
        $this->assertEquals('Mango Tree', $freshListing->stock->cycle->crop->crop_name);
        $this->assertEquals('Class A', $freshListing->stock->quality_grade);
        $this->assertEquals($recommendedPricePerKg, (float)$freshListing->asking_price_per_kg);
    }
}
