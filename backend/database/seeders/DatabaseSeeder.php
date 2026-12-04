<?php

namespace Database\Seeders;

use App\Models\Adjustment;
use App\Models\Branch;
use App\Models\Chat;
use App\Models\Crop;
use App\Models\CropCategory;
use App\Models\Cycle;
use App\Models\CycleCalculator;
use App\Models\CycleMetric;
use App\Models\CycleProfitShare;
use App\Models\Deal;
use App\Models\DealInspection;
use App\Models\Document;
use App\Models\Expense;
use App\Models\ExpenseItem;
use App\Models\Listing;
use App\Models\LocalBuy;
use App\Models\Offer;
use App\Models\Payment;
use App\Models\Result;
use App\Models\Stock;
use App\Models\User;
use App\Models\Worker;
use App\Support\CropCatalog;
use Illuminate\Database\Seeder;
use Illuminate\Support\Facades\Hash;

class DatabaseSeeder extends Seeder
{
    /**
     * Seed the application's database.
     */
    public function run(): void
    {
        // 1. Users
        $admin = User::create([
            'first_name' => 'Juan',
            'middle_name' => 'Mercado',
            'last_name' => 'Admin',
            'email' => 'admin@cropdirect.ph',
            'password' => Hash::make('password123'),
            'role' => 'admin',
            'verification' => 'verified',
        ]);

        // A delegated assistant can review documents and care for ordinary
        // accounts, but cannot make admin-level changes.
        User::create([
            'first_name' => 'Ana',
            'middle_name' => 'Reyes',
            'last_name' => 'Assistant',
            'email' => 'assistant@cropdirect.ph',
            'password' => Hash::make('password123'),
            'role' => 'assistant',
            'verification' => 'verified',
        ]);

        $manager = User::create([
            'first_name' => 'Maria',
            'middle_name' => 'Clara',
            'last_name' => 'Manager',
            'company_name' => 'Sibugay Mango Farms',
            'business_type' => 'Farm Group / Association',
            'tin_dti_number' => '123-456-789-000',
            'street' => 'Purok 3, Magsaysay Street',
            'barangay' => 'Barangay Santa Maria',
            'city_municipality' => 'Alicia',
            'province' => 'Zamboanga Sibugay',
            'region' => 'Region IX — Zamboanga Peninsula',
            'postal_code' => '7003',
            'email' => 'manager@cropdirect.ph',
            'password' => Hash::make('password123'),
            'role' => 'manager',
            'verification' => 'verified',
        ]);

        $buyer = User::create([
            'first_name' => 'Carlos',
            'middle_name' => 'Dela Rosa',
            'last_name' => 'Buyer',
            'email' => 'buyer@cropdirect.ph',
            'password' => Hash::make('password123'),
            'role' => 'buyer',
            'verification' => 'verified',
        ]);

        $owner = User::create([
            'first_name' => 'Rosa',
            'middle_name' => 'Mendoza',
            'last_name' => 'Owner',
            'birthdate' => '1985-04-12',
            'company_name' => 'Rosa Mango Group',
            'business_type' => 'Sole Proprietorship',
            'tin_dti_number' => '987-654-321-000',
            'street' => '12 Rizal Avenue',
            'barangay' => 'Barangay Sanito',
            'city_municipality' => 'Ipil',
            'province' => 'Zamboanga Sibugay',
            'region' => 'Region IX — Zamboanga Peninsula',
            'postal_code' => '7001',
            'email' => 'owner@cropdirect.ph',
            'password' => Hash::make('password123'),
            'role' => 'business_owner',
            'verification' => 'verified',
        ]);

        // A pending owner demonstrates the business approval queue.
        $pendingOwner = User::create([
            'first_name' => 'Andres',
            'last_name' => 'Reyes',
            'birthdate' => '1990-08-03',
            'company_name' => 'Andres Agri Ventures',
            'business_type' => 'Partnership',
            'tin_dti_number' => '456-789-123-000',
            'street' => '8 Maharlika Road',
            'barangay' => 'Barangay Titay',
            'city_municipality' => 'Titay',
            'province' => 'Zamboanga Sibugay',
            'region' => 'Region IX — Zamboanga Peninsula',
            'postal_code' => '7031',
            'email' => 'newowner@cropdirect.ph',
            'password' => Hash::make('password123'),
            'role' => 'business_owner',
            'verification' => 'pending',
        ]);

        // A business owner can run several branches, each led by one manager.
        Branch::create([
            'owner_id' => $owner->id,
            'manager_id' => $manager->id,
            'name' => 'La Paz Mango Branch',
            'address' => 'La Paz, Alicia, Zamboanga Sibugay',
        ]);

        Branch::create([
            'owner_id' => $owner->id,
            'name' => 'Ipil Mango Branch',
            'address' => 'Ipil, Zamboanga Sibugay',
        ]);

        // 2. Documents
        Document::create([
            'user_id' => $manager->id,
            'document_type' => 'Government ID',
            'status' => 'approved',
            'verified_at' => now(),
        ]);

        Document::create([
            'user_id' => $manager->id,
            'document_type' => 'Barangay Certificate of Farming',
            'status' => 'approved',
            'verified_at' => now(),
        ]);

        Document::create([
            'user_id' => $buyer->id,
            'document_type' => 'DTI Business Registration',
            'status' => 'approved',
            'verified_at' => now(),
        ]);

        Document::create([
            'user_id' => $owner->id,
            'document_type' => 'Business Permit',
            'status' => 'approved',
            'verified_at' => now(),
        ]);

        Document::create([
            'user_id' => $pendingOwner->id,
            'document_type' => 'DTI Business Registration',
            'status' => 'pending',
        ]);

        // 3. Crop catalogue — any harvestable produce can be listed for bidding.
        $this->call(CropCategorySeeder::class);
        $fruitCategory = CropCategory::where('slug', 'fruits')->firstOrFail();
        $rootCategory = CropCategory::where('slug', 'root-crops')->firstOrFail();
        $legumeCategory = CropCategory::where('slug', 'legumes')->firstOrFail();

        // One farm group can run several crop types at once.
        $mango = Crop::create([
            'crop_name' => 'Mango Tree',
            'crop_category_id' => $fruitCategory->id,
            'scientific_name' => 'Mangifera indica',
            'crop_type' => CropCatalog::TYPE_FRUIT,
            'harvest_model' => CropCatalog::HARVEST_PERIODIC,
        ]);
        $banana = Crop::create([
            'crop_name' => 'Banana',
            'crop_category_id' => $fruitCategory->id,
            'scientific_name' => 'Musa acuminata',
            'crop_type' => CropCatalog::TYPE_FRUIT,
            'harvest_model' => CropCatalog::HARVEST_CONTINUOUS,
        ]);
        // A crop with a single harvest window; it has no cycles yet.
        Crop::create([
            'crop_name' => 'Cassava',
            'crop_category_id' => $rootCategory->id,
            'scientific_name' => 'Manihot esculenta',
            'crop_type' => CropCatalog::TYPE_ROOT,
            'harvest_model' => CropCatalog::HARVEST_ONE_TIME,
        ]);
        Crop::create([
            'crop_name' => 'Peanut',
            'crop_category_id' => $legumeCategory->id,
            'scientific_name' => 'Arachis hypogaea',
            'crop_type' => CropCatalog::TYPE_LEGUME,
            'harvest_model' => CropCatalog::HARVEST_ONE_TIME,
        ]);

        // 4. Workers
        $worker1 = Worker::create(['name' => 'Danilo Ramos', 'salary' => 12500.00]);
        $worker2 = Worker::create(['name' => 'Benigno Cruz', 'salary' => 11800.00]);
        $worker3 = Worker::create(['name' => 'Rodrigo Reyes', 'salary' => 13000.00]);

        // 5. Cycles (separate production runs per crop)
        $cycle1 = Cycle::create([
            'crop_id' => $mango->id,
            'farmer_id' => $manager->id,
            'tree_count' => 80,
            'total_puhunan' => 30500.00,
            'status' => 'active',
            'target_profit' => 0.00,
            'length_days' => 110,
            'starting_date' => now()->subDays(60)->toDateString(),
            'end_date' => now()->addDays(50)->toDateString(),
            'stage' => 'maintenance',
            'date_from' => now()->subDays(60)->toDateString(),
            'date_to' => now()->addDays(50)->toDateString(),
        ]);

        $cycle2 = Cycle::create([
            'crop_id' => $mango->id,
            'farmer_id' => $manager->id,
            'tree_count' => 120,
            'total_puhunan' => 85000.00,
            'status' => 'harvested',
            'target_profit' => 60000.00,
            'length_days' => 115,
            'starting_date' => now()->subDays(120)->toDateString(),
            'end_date' => now()->subDays(5)->toDateString(),
            'stage' => 'harvest',
            'date_from' => now()->subDays(120)->toDateString(),
            'date_to' => now()->subDays(5)->toDateString(),
        ]);

        // A second active cycle for a different crop. It is newer than the
        // mango cycle, so the seeded dashboards open on Banana by default.
        $bananaCycle = Cycle::create([
            'crop_id' => $banana->id,
            'farmer_id' => $manager->id,
            'tree_count' => 150,
            'total_puhunan' => 18000.00,
            'status' => 'active',
            'target_profit' => 12000.00,
            'length_days' => 90,
            'starting_date' => now()->subDays(25)->toDateString(),
            'end_date' => now()->addDays(65)->toDateString(),
            'stage' => 'maintenance',
            'date_from' => now()->subDays(25)->toDateString(),
            'date_to' => now()->addDays(65)->toDateString(),
        ]);

        // Per-crop quantities on the pivot. Kept in sync with the legacy
        // tree_count values so old screens and new screens agree.
        $cycle1->crops()->sync([$mango->id => ['quantity' => $cycle1->tree_count]]);
        $cycle2->crops()->sync([$mango->id => ['quantity' => $cycle2->tree_count]]);
        $bananaCycle->crops()->sync([$banana->id => ['quantity' => $bananaCycle->tree_count]]);

        // 6. Cycle Calculators
        CycleCalculator::create([
            'cycle_id' => $cycle1->id,
            'desired_profit' => 0.00,
            'expected_yield_kg' => 9600.00, // 80 trees * ~120kg
            'target_selling_price_per_kg' => null,
            'projected_roi_percentage' => 0.00,
            'created_at' => now(),
        ]);

        CycleCalculator::create([
            'cycle_id' => $cycle2->id,
            'desired_profit' => 60000.00,
            'expected_yield_kg' => 5000.00,
            'target_selling_price_per_kg' => 58.00,
            'projected_roi_percentage' => 70.58,
            'created_at' => now(),
        ]);

        CycleCalculator::create([
            'cycle_id' => $bananaCycle->id,
            'desired_profit' => 12000.00,
            'expected_yield_kg' => 6000.00,
            'target_selling_price_per_kg' => 50.00,
            'projected_roi_percentage' => 66.67,
            'created_at' => now(),
        ]);

        // 7. Expenses for Different Things
        Expense::create([
            'cycle_id' => $cycle1->id,
            'category' => 'Flower Inducer & Foliar Stimulant',
            'worker_id' => null,
            'amount' => 9500.00,
            'expense_date' => now()->subDays(60),
            'input_date' => now()->subDays(60),
        ]);

        Expense::create([
            'cycle_id' => $cycle1->id,
            'category' => 'Fertilizer & Soil Nutrients',
            'worker_id' => null,
            'amount' => 15000.00,
            'expense_date' => now()->subDays(45),
            'input_date' => now()->subDays(45),
        ]);

        Expense::create([
            'cycle_id' => $cycle1->id,
            'category' => 'Pest & Insect Protection',
            'worker_id' => $worker1->id,
            'amount' => 6000.00,
            'expense_date' => now()->subDays(30),
            'input_date' => now()->subDays(30),
        ]);

        Expense::create([
            'cycle_id' => $cycle2->id,
            'category' => 'Flower Inducer & Spraying',
            'worker_id' => null,
            'amount' => 20000.00,
            'expense_date' => now()->subDays(115),
            'input_date' => now()->subDays(115),
        ]);

        Expense::create([
            'cycle_id' => $cycle2->id,
            'category' => 'Fruit Bagging Materials & Labor',
            'worker_id' => $worker2->id,
            'amount' => 28000.00,
            'expense_date' => now()->subDays(70),
            'input_date' => now()->subDays(70),
        ]);

        Expense::create([
            'cycle_id' => $cycle2->id,
            'category' => 'Pest & Anthracnose Management',
            'worker_id' => null,
            'amount' => 18500.00,
            'expense_date' => now()->subDays(40),
            'input_date' => now()->subDays(40),
        ]);

        Expense::create([
            'cycle_id' => $cycle2->id,
            'category' => 'Labor - Harvesting & Crates',
            'worker_id' => $worker3->id,
            'amount' => 18500.00,
            'expense_date' => now()->subDays(6),
            'input_date' => now()->subDays(6),
        ]);

        // Banana cycle has its own costs; mango totals stay unchanged.
        Expense::create([
            'cycle_id' => $bananaCycle->id,
            'category' => 'Planting Materials & Suckers',
            'worker_id' => null,
            'amount' => 6500.00,
            'expense_date' => now()->subDays(25),
            'input_date' => now()->subDays(25),
        ]);

        Expense::create([
            'cycle_id' => $bananaCycle->id,
            'category' => 'Fertilizer & Soil Nutrients',
            'worker_id' => null,
            'amount' => 4200.00,
            'expense_date' => now()->subDays(18),
            'input_date' => now()->subDays(18),
        ]);

        Expense::create([
            'cycle_id' => $bananaCycle->id,
            'category' => 'Labor - Weeding & Bunch Care',
            'worker_id' => $worker2->id,
            'amount' => 2800.00,
            'expense_date' => now()->subDays(10),
            'input_date' => now()->subDays(10),
        ]);

        // 7a. Expense records + line items (reference structure)
        $stages = [
            'Flower' => 'flowering',
            'Fertilizer' => 'planning',
            'Pest' => 'maintenance',
            'Fruit Bagging' => 'bagging',
            'Labor - Harvesting' => 'harvest',
        ];

        foreach (Expense::orderBy('id')->get() as $expense) {
            $stage = 'whole_cycle';

            foreach ($stages as $needle => $value) {
                if (str_contains((string) $expense->category, $needle)) {
                    $stage = $value;
                    break;
                }
            }

            $expense->update([
                'supplier_name' => 'Sibugay Local Supplier',
                'date' => $expense->expense_date,
                'stage' => $stage,
                'notes' => 'Recorded from the group interview.',
            ]);

            ExpenseItem::create([
                'expense_id' => $expense->id,
                'worker_id' => $expense->worker_id,
                'expense_date' => $expense->expense_date,
                'category' => $expense->category,
                'description' => $expense->category,
                'qty' => 1,
                'unit_price' => $expense->amount,
                'total_amount' => $expense->amount,
            ]);
        }

        // 8. Results
        Result::create([
            'cycle_id' => $cycle2->id,
            'total_revenue' => 145000.00,
            'total_transport_cost' => 6500.00,
            'final_net_profit' => 53500.00,
        ]);

        // 8a. Derived cycle metrics (reference spreadsheet formulas)
        CycleMetric::create([
            'cycle_id' => $cycle2->id,
            'cost_per_tree' => 708.33,
            'yield_per_tree_kg' => 41.67,
            'cost_per_kg' => 17.00,
            'break_even_price_per_kg' => 17.00,
            'average_selling_price_per_kg' => 29.00,
            'net_income' => 53500.00,
            'net_income_per_tree' => 445.83,
            'profit_margin_percentage' => 36.90,
            'created_at' => now(),
        ]);

        // 8b. Profit-sharing rules (1 share owner : 4 shares spray team + financier)
        foreach ([$cycle1, $cycle2, $bananaCycle] as $cycle) {
            CycleProfitShare::create([
                'cycle_id' => $cycle->id,
                'stakeholder_role' => 'Tree owner',
                'share_count' => 1,
                'percentage' => 20.00,
                'description' => 'Owner of the tree. Absorbs the shortfall first if the season fails.',
                'created_at' => now(),
            ]);

            CycleProfitShare::create([
                'cycle_id' => $cycle->id,
                'stakeholder_role' => 'Spray team + financier (combined)',
                'share_count' => 4,
                'percentage' => 80.00,
                'description' => 'Divided among booked shares. Sprayers on daily wages get no share.',
                'created_at' => now(),
            ]);
        }

        // 9. Stocks (harvested per grade in each crop cycle)
        $stock1 = Stock::create([
            'cycle_id' => $cycle2->id,
            'quantity_harvested_kg' => 2500.00,
            'quantity_remaining_kg' => 1200.00,
            'quality_grade' => 'Class A', // Export / Premium Grade
        ]);

        $stock2 = Stock::create([
            'cycle_id' => $cycle2->id,
            'quantity_harvested_kg' => 1800.00,
            'quantity_remaining_kg' => 1800.00,
            'quality_grade' => 'Class B', // Local Commercial Grade
        ]);

        $stock3 = Stock::create([
            'cycle_id' => $cycle2->id,
            'quantity_harvested_kg' => 700.00,
            'quantity_remaining_kg' => 700.00,
            'quality_grade' => 'Class C', // Processing Grade
        ]);

        $bananaStock = Stock::create([
            'cycle_id' => $bananaCycle->id,
            'quantity_harvested_kg' => 900.00,
            'quantity_remaining_kg' => 900.00,
            'quality_grade' => 'Class A',
        ]);

        // 10. Local Buys
        $localBuy1 = LocalBuy::create([
            'stock_id' => $stock1->id,
            'quantity' => 300.00,
            'price_per_kg' => 56.00,
        ]);

        // 11. Listings
        $listing1 = Listing::create([
            'stock_id' => $stock1->id,
            'quantity_kg' => 1000.00,
            'asking_price_per_kg' => 58.00,
            'is_transportation_avail' => true,
            'status' => 'available',
        ]);

        // 12. Offers
        $offer1 = Offer::create([
            'buyer_id' => $buyer->id,
            'listing_id' => $listing1->id,
            'offered_price_per_kg' => 57.00,
            'valid_until' => now()->addDays(5),
            'role' => 'buyer',
            'status' => 'accepted',
            'verification' => 'verified',
        ]);

        // 13. Deals
        $deal1 = Deal::create([
            'offer_id' => $offer1->id,
            'agreed_price_per_kg' => 57.00,
            'agree_price_per_kg' => 57.00,
            'delivery_date' => now()->addDays(3)->toDateString(),
            'status' => 'inspected',
        ]);

        // 14. Adjustments
        Adjustment::create([
            'deal_id' => $deal1->id,
            'original_price' => 57.00,
            'revised_price' => 56.50,
            'reason' => 'Slight transit delay volume compensation discount',
        ]);

        // 15. Deal Inspections
        DealInspection::create([
            'deal_id' => $deal1->id,
            'arrival_date' => now()->addDays(3)->toDateString(),
            'inspection_status' => 'passed',
            'accepted' => true,
            'status' => 'approved',
        ]);

        // 16. Payments
        Payment::create([
            'deal_id_local_id' => $deal1->id,
            'payment_type' => 'Bank Transfer',
            'amount' => 56500.00,
            'paid_in' => 'PHP',
            'paid_at' => now(),
        ]);

        Payment::create([
            'deal_id_local_id' => $deal1->id,
            'payment_type' => 'Partial Payment',
            'amount' => 16800.00,
            'paid_in' => 'Cash',
            'paid_at' => now()->subDays(5),
        ]);

        // 17. Chats
        Chat::create([
            'from_id' => $buyer->id,
            'to_id' => $manager->id,
            'messages' => 'Hello Maria, is the 1000kg mango lot ready for pickup on Thursday?',
            'time_stamp' => now()->subHours(4),
            'seen' => true,
            'status' => 'delivered',
        ]);

        Chat::create([
            'from_id' => $manager->id,
            'to_id' => $buyer->id,
            'messages' => 'Good day Carlos! Yes, all sacks are sorted, weighed, and ready at the designated warehouse.',
            'time_stamp' => now()->subHours(3),
            'seen' => true,
            'status' => 'delivered',
        ]);

        Chat::create([
            'from_id' => $buyer->id,
            'to_id' => $manager->id,
            'messages' => 'Excellent. The payment of PHP 56,500 has been transferred. Thank you!',
            'time_stamp' => now()->subHour(),
            'seen' => false,
            'status' => 'delivered',
        ]);
    }
}
