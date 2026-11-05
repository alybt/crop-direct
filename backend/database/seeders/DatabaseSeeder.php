<?php

namespace Database\Seeders;

use App\Models\Adjustment;
use App\Models\Chat;
use App\Models\Crop;
use App\Models\Cycle;
use App\Models\CycleCalculator;
use App\Models\Deal;
use App\Models\DealInspection;
use App\Models\Document;
use App\Models\Expense;
use App\Models\Listing;
use App\Models\LocalBuy;
use App\Models\Offer;
use App\Models\Payment;
use App\Models\Result;
use App\Models\Stock;
use App\Models\User;
use App\Models\Worker;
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

        $manager = User::create([
            'first_name' => 'Maria',
            'middle_name' => 'Clara',
            'last_name' => 'Manager',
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

        $farmer1 = User::create([
            'first_name' => 'Antonio',
            'middle_name' => 'Bautista',
            'last_name' => 'Luna',
            'email' => 'antonio@cropdirect.ph',
            'password' => Hash::make('password123'),
            'role' => 'manager', // agricultural producer/manager
            'verification' => 'verified',
        ]);

        $farmer2 = User::create([
            'first_name' => 'Elena',
            'middle_name' => 'Perez',
            'last_name' => 'Santos',
            'email' => 'elena@cropdirect.ph',
            'password' => Hash::make('password123'),
            'role' => 'manager',
            'verification' => 'verified',
        ]);

        // 2. Documents
        Document::create([
            'user_id' => $farmer1->id,
            'document_type' => 'Government ID',
            'status' => 'approved',
            'verified_at' => now(),
        ]);

        Document::create([
            'user_id' => $farmer1->id,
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

        // 3. Crops (Focused exclusively on Mango Tree)
        $mango = Crop::create(['crop_name' => 'Mango Tree']);

        // 4. Workers
        $worker1 = Worker::create(['name' => 'Danilo Ramos', 'salary' => 12500.00]);
        $worker2 = Worker::create(['name' => 'Benigno Cruz', 'salary' => 11800.00]);
        $worker3 = Worker::create(['name' => 'Rodrigo Reyes', 'salary' => 13000.00]);

        // 5. Cycles (Mango Tree Production Cycles)
        $cycle1 = Cycle::create([
            'crop_id' => $mango->id,
            'farmer_id' => $farmer1->id,
            'tree_count' => 80,
            'total_puhunan' => 30500.00,
            'status' => 'active',
            'target_profit' => 0.00,
            'date_from' => now()->subDays(60)->toDateString(),
            'date_to' => now()->addDays(50)->toDateString(),
        ]);

        $cycle2 = Cycle::create([
            'crop_id' => $mango->id,
            'farmer_id' => $farmer2->id,
            'tree_count' => 120,
            'total_puhunan' => 85000.00,
            'status' => 'harvested',
            'target_profit' => 60000.00,
            'date_from' => now()->subDays(120)->toDateString(),
            'date_to' => now()->subDays(5)->toDateString(),
        ]);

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

        // 8. Results
        Result::create([
            'cycle_id' => $cycle2->id,
            'total_revenue' => 145000.00,
            'total_transport_cost' => 6500.00,
            'final_net_profit' => 53500.00,
        ]);

        // 9. Stocks (Harvested per Grade in this Cycle)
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
            'status' => 'in_transit',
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
            'deal_id_local_id' => $localBuy1->id,
            'payment_type' => 'Cash',
            'amount' => 16800.00,
            'paid_in' => 'PHP',
            'paid_at' => now()->subDays(5),
        ]);

        // 17. Chats
        Chat::create([
            'from_id' => $buyer->id,
            'to_id' => $farmer2->id,
            'messages' => 'Hello Elena, is the 1000kg Red Onion ready for pickup on Thursday?',
            'time_stamp' => now()->subHours(4),
            'seen' => true,
            'status' => 'delivered',
        ]);

        Chat::create([
            'from_id' => $farmer2->id,
            'to_id' => $buyer->id,
            'messages' => 'Good day Carlos! Yes, all sacks are sorted, weighed, and ready at the designated warehouse.',
            'time_stamp' => now()->subHours(3),
            'seen' => true,
            'status' => 'delivered',
        ]);

        Chat::create([
            'from_id' => $buyer->id,
            'to_id' => $farmer2->id,
            'messages' => 'Excellent. The payment of PHP 56,500 has been transferred. Thank you!',
            'time_stamp' => now()->subHour(),
            'seen' => false,
            'status' => 'delivered',
        ]);
    }
}
