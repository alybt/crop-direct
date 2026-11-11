<?php
require_once __DIR__ . '/../init.php';

use App\Models\Stock;
use App\Models\Listing;
use App\Models\Cycle;

$user = require_role(['manager'], '../');
$stockId = isset($_GET['stock_id']) ? (int)$_GET['stock_id'] : 0;
$cycleId = isset($_GET['cycle_id']) ? (int)$_GET['cycle_id'] : 0;

// Handle Listing Creation
if (($_SERVER['REQUEST_METHOD'] ?? 'GET') === 'POST' && isset($_POST['action']) && $_POST['action'] === 'create_listing') {
    $pStockId = (int)($_POST['stock_id'] ?? 0);
    $quantityKg = (float)($_POST['quantity_kg'] ?? 0);
    $askingPrice = (float)($_POST['asking_price_per_kg'] ?? 0);
    $isTransportation = (int)($_POST['is_transportation_avail'] ?? 0) === 1;
    $desiredProfitInput = !empty($_POST['desired_profit']) ? (float)$_POST['desired_profit'] : null;

    // Check ownership
    $stock = Stock::where('id', $pStockId)->whereHas('cycle', function ($q) use ($user) {
        $q->where('farmer_id', $user->id);
    })->with(['cycle.crop', 'cycle.expenses'])->first();

    if (!$stock) {
        set_flash('error', "Invalid stock lot selected. You can only create listings from your own harvested stock.");
    } elseif ($quantityKg <= 0 || $quantityKg > (float)$stock->quantity_remaining_kg) {
        set_flash('error', "Listing quantity must be between 1 and the remaining stock (" . number_format((float)$stock->quantity_remaining_kg, 2) . " kg).");
    } elseif ($askingPrice <= 0) {
        set_flash('error', "Please specify a positive asking price per kilogram.");
    } else {
        // Optionally update cycle target_profit if entered here
        if ($desiredProfitInput !== null && $desiredProfitInput > 0 && (float)$stock->cycle->target_profit <= 0) {
            $stock->cycle->target_profit = $desiredProfitInput;
            $stock->cycle->save();
        }

        $listing = Listing::create([
            'stock_id' => $stock->id,
            'quantity_kg' => $quantityKg,
            'asking_price_per_kg' => $askingPrice,
            'is_transportation_avail' => $isTransportation,
            'status' => 'available',
        ]);

        $cName = $stock->cycle->crop->crop_name ?? 'Mango';
        $grade = $stock->quality_grade ?? 'Standard';
        set_flash('success', "Marketplace listing #{$listing->id} for " . number_format($quantityKg, 2) . " kg of {$cName} ({$grade}) at PHP " . number_format($askingPrice, 2) . "/kg published successfully!");
        header("Location: my_listings.php");
        exit;
    }
}

$availableStocksQuery = Stock::whereHas('cycle', function ($q) use ($user) {
        $q->where('farmer_id', $user->id);
    })
    ->where('quantity_remaining_kg', '>', 0)
    ->with(['cycle.crop', 'cycle.expenses', 'cycle.stocks'])
    ->orderBy('id', 'desc');

if ($cycleId > 0) {
    $availableStocksQuery->where('cycle_id', $cycleId);
}

$availableStocks = $availableStocksQuery->get();

// If cycle was specified but no specific stockId, select the first available stock of that cycle
if ($stockId === 0 && $cycleId > 0 && $availableStocks->isNotEmpty()) {
    $selectedStock = $availableStocks->first();
} else {
    $selectedStock = $stockId > 0 ? Stock::with(['cycle.crop', 'cycle.expenses', 'cycle.stocks'])->find($stockId) : null;
}

// Financials of the selected stock's cycle
$cycleExpensesTotal = 0;
$cycleHarvestedTotal = 0;
$breakevenCostPerKg = 0;
$existingCycleTargetProfit = 0;

if ($selectedStock && $selectedStock->cycle) {
    $cycleExpensesTotal = (float)$selectedStock->cycle->expenses->sum('amount');
    if ($cycleExpensesTotal <= 0) {
        $cycleExpensesTotal = (float)$selectedStock->cycle->total_puhunan;
    }
    $cycleHarvestedTotal = (float)$selectedStock->cycle->stocks->sum('quantity_harvested_kg');
    if ($cycleHarvestedTotal > 0 && $cycleExpensesTotal > 0) {
        $breakevenCostPerKg = round($cycleExpensesTotal / $cycleHarvestedTotal, 2);
    }
    $existingCycleTargetProfit = (float)$selectedStock->cycle->target_profit;
}
?>
<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>CropDirect - Post Marketplace Listing</title>
    <style>
        .page-navigation-bar {
            display: flex;
            gap: 10px;
            align-items: center;
            flex-wrap: wrap;
            margin-bottom: 24px;
        }
        .form-grid {
            display: grid;
            grid-template-columns: repeat(auto-fit, minmax(280px, 1fr));
            gap: 16px;
        }
        .form-group {
            margin-bottom: 18px;
        }
        .form-group label {
            display: block;
            font-weight: 600;
            color: #0B3C49;
            margin-bottom: 6px;
            font-size: 0.95rem;
        }
        .form-control {
            width: 100%;
            padding: 10px 14px;
            border: 1px solid rgba(11, 60, 73, 0.25);
            border-radius: 6px;
            font-size: 0.95rem;
            color: #1E2A2E;
            background-color: #FFFFFF;
            transition: border-color 0.2s, box-shadow 0.2s;
        }
        .form-control:focus {
            outline: none;
            border-color: #1B998B;
            box-shadow: 0 0 0 3px rgba(27, 153, 139, 0.15);
        }
        .help-text {
            font-size: 0.825rem;
            color: rgba(30, 42, 46, 0.75);
            margin-top: 5px;
            display: block;
        }
        .info-box {
            background-color: #FFFFFF;
            border-left: 4px solid #1B998B;
            border-radius: 8px;
            padding: 16px 20px;
            margin-top: 14px;
            box-shadow: 0 2px 6px rgba(11, 60, 73, 0.04);
        }
        .info-box h4 {
            color: #0B3C49;
            font-size: 0.95rem;
            margin-bottom: 8px;
        }
        .info-box ul {
            margin-left: 18px;
            color: #1E2A2E;
            font-size: 0.875rem;
            line-height: 1.6;
        }
        .empty-alert-card {
            background-color: #FFFFFF;
            border-left: 5px solid #FFB627;
            border-radius: 10px;
            padding: 24px;
            margin-bottom: 24px;
            box-shadow: 0 4px 12px rgba(11, 60, 73, 0.05);
        }
        .empty-alert-card h3 {
            color: #0B3C49;
            margin-bottom: 8px;
            font-size: 1.2rem;
        }
        .empty-alert-card p {
            color: rgba(30, 42, 46, 0.8);
            font-size: 0.95rem;
            margin-bottom: 12px;
        }
        .live-derivation-card {
            background-color: #FFFFFF;
            border: 1px solid rgba(27, 153, 139, 0.3);
            border-radius: 8px;
            padding: 16px 20px;
            margin: 16px 0;
            box-shadow: 0 2px 6px rgba(0,0,0,0.02);
        }
        .live-derivation-card h4 {
            color: #0B3C49;
            margin-bottom: 10px;
            font-size: 1rem;
            border-bottom: 1px solid rgba(11, 60, 73, 0.1);
            padding-bottom: 6px;
        }
        .derivation-row {
            display: flex;
            justify-content: space-between;
            align-items: center;
            margin-bottom: 6px;
            font-size: 0.9rem;
            color: #1E2A2E;
        }
        .derivation-highlight-row {
            display: flex;
            justify-content: space-between;
            align-items: center;
            margin-top: 12px;
            padding-top: 10px;
            border-top: 2px dashed rgba(27, 153, 139, 0.3);
            flex-wrap: wrap;
            gap: 10px;
        }
        .radio-option-group {
            display: flex;
            flex-direction: column;
            gap: 10px;
            margin-top: 8px;
        }
        .radio-label {
            display: flex;
            align-items: center;
            gap: 10px;
            cursor: pointer;
            font-size: 0.925rem;
            color: #0B3C49;
            background-color: #FFFFFF;
            padding: 10px 14px;
            border-radius: 6px;
            border: 1px solid rgba(11, 60, 73, 0.15);
            transition: border-color 0.2s, background-color 0.2s;
        }
        .radio-label:hover {
            border-color: #1B998B;
            background-color: rgba(207, 239, 233, 0.3);
        }
        .radio-label input[type="radio"] {
            accent-color: #1B998B;
            width: 18px;
            height: 18px;
        }
    </style>
</head>
<body>
    <?php render_nav('../'); ?>

    <div class="dashboard-header">
        <h1>Post Marketplace Listing</h1>
        <p class="subtitle">Publish harvested produce to the commercial marketplace with live break-even and profit-based pricing calculators.</p>
    </div>

    <!-- Navigation Bar -->
    <div class="page-navigation-bar">
        <a href="index.php" class="btn-sm secondary">&larr; Back to Seller Dashboard</a>
        <a href="my_listings.php" class="btn-sm">Manage My Active Listings</a>
        <a href="cycles.php" class="btn-sm">View Farming Cycles</a>
        <a href="harvest_breakdown.php" class="btn-sm">Harvest Breakdown</a>
    </div>

    <?php if ($availableStocks->isEmpty()): ?>
        <!-- Empty State Card -->
        <div class="empty-alert-card">
            <h3>⚠️ No Harvested Stock Available for Listing</h3>
            <p>You need to record harvested produce for your cycle before posting a marketplace listing.</p>
            <div>
                <?php if ($cycleId > 0): ?>
                    <a href="cycle_details.php?id=<?= $cycleId; ?>#harvest-section" class="btn-primary">&rarr; Go to Cycle #<?= $cycleId; ?> to Record Harvest &rarr;</a>
                <?php else: ?>
                    <a href="harvest_breakdown.php" class="btn-primary">&rarr; Record Seasonal Harvest Breakdown &rarr;</a>
                <?php endif; ?>
            </div>
        </div>
    <?php else: ?>
        <form method="POST" action="post_listing.php" id="listingForm">
            <input type="hidden" name="action" value="create_listing">

            <!-- Section 1: Stock Selection -->
            <div class="card">
                <h3>1. Select Harvested Stock Lot (Cycle &amp; Grade)</h3>

                <div class="form-group">
                    <label for="stock_id">Harvested Stock Lot:*</label>
                    <select id="stock_id" name="stock_id" class="form-control" required onchange="onStockChange(this.value)">
                        <option value="">-- Choose Stock Lot --</option>
                        <?php foreach ($availableStocks as $stk): ?>
                            <?php
                                $cName = $stk->cycle->crop->crop_name ?? 'Mango Tree';
                                $trees = $stk->cycle->tree_count ? $stk->cycle->tree_count . ' trees' : '';
                            ?>
                            <option value="<?= $stk->id; ?>"
                                data-rem="<?= (float)$stk->quantity_remaining_kg; ?>"
                                data-cycle="<?= $stk->cycle_id; ?>"
                                data-grade="<?= htmlspecialchars($stk->quality_grade ?? 'Standard', ENT_QUOTES, 'UTF-8'); ?>"
                                <?= ($selectedStock && $selectedStock->id === $stk->id) ? 'selected' : ''; ?>>
                                Lot #<?= $stk->id; ?> (Cycle #<?= $stk->cycle_id; ?>): <?= htmlspecialchars($cName, ENT_QUOTES, 'UTF-8'); ?> - <?= htmlspecialchars($stk->quality_grade ?? 'Standard', ENT_QUOTES, 'UTF-8'); ?> (<?= number_format((float)$stk->quantity_remaining_kg, 2); ?> kg available)
                            </option>
                        <?php endforeach; ?>
                    </select>
                </div>

                <?php if ($selectedStock): ?>
                    <div class="info-box" id="cycle_info_box">
                        <h4>Selected Cycle #<?= $selectedStock->cycle_id; ?> Economics:</h4>
                        <ul>
                            <li>Crop: <strong><?= htmlspecialchars($selectedStock->cycle->crop->crop_name ?? 'Mango Tree', ENT_QUOTES, 'UTF-8'); ?></strong> (<?= $selectedStock->cycle->tree_count ? number_format($selectedStock->cycle->tree_count) . ' trees' : 'Tree count not set'; ?>)</li>
                            <li>Grade: <span class="badge" style="background-color:#0B3C49;"><?= htmlspecialchars($selectedStock->quality_grade ?? 'Standard', ENT_QUOTES, 'UTF-8'); ?></span></li>
                            <li>Total Logged Expenses for Cycle: <strong>PHP <?= number_format($cycleExpensesTotal, 2); ?></strong></li>
                            <li>Total Harvested Volume across grades: <strong><?= number_format($cycleHarvestedTotal, 2); ?> kg</strong></li>
                            <li>Breakeven Cost of Production: <strong style="color: #FF7A3D;">PHP <?= number_format($breakevenCostPerKg, 2); ?> / kg</strong></li>
                        </ul>
                    </div>
                <?php endif; ?>
            </div>

            <!-- Section 2: Volume & Desired Profit Pricing Calculator -->
            <div class="card">
                <h3>2. Desired Profit &amp; Price Derivation</h3>

                <div class="form-grid">
                    <div class="form-group">
                        <label for="quantity_kg">Quantity to List for Sale (Kilograms):*</label>
                        <input type="number" id="quantity_kg" name="quantity_kg" class="form-control" step="0.01" min="1" placeholder="e.g. 500.00" value="<?= $selectedStock ? (float)$selectedStock->quantity_remaining_kg : ''; ?>" required>
                        <small class="help-text">Maximum available in this lot: <span id="max_kg_display" style="font-weight:700; color:#0B3C49;"><?= $selectedStock ? number_format((float)$selectedStock->quantity_remaining_kg, 2) : '0'; ?></span> kg</small>
                    </div>

                    <div class="form-group">
                        <label for="desired_profit">Desired Net Profit for this Listing (PHP):</label>
                        <input type="number" id="desired_profit" name="desired_profit" class="form-control" step="0.01" min="0" placeholder="e.g. 25000.00" value="<?= $existingCycleTargetProfit > 0 ? $existingCycleTargetProfit : ''; ?>">
                        <small class="help-text">Enter desired profit. Pricing calculator will derive recommended price per kg.</small>
                    </div>
                </div>

                <!-- Live Pricing Derivation Box -->
                <div class="live-derivation-card">
                    <h4>Live Price Derivation Calculator</h4>
                    <div class="derivation-row">
                        <span>Allocated Cost of Production:</span>
                        <strong id="disp_allocated_cost">PHP 0.00</strong>
                    </div>
                    <div class="derivation-row">
                        <span>Target Total Gross Return:</span>
                        <strong id="disp_target_return">PHP 0.00</strong>
                    </div>
                    <div class="derivation-highlight-row">
                        <div style="font-size: 1rem; color: #0B3C49; font-weight: 700;">
                            Recommended Asking Price:
                            <span id="disp_rec_price" style="color: #1B998B; font-weight: 800; font-size: 1.15rem; margin-left: 6px;">PHP 0.00 / kg</span>
                        </div>
                        <button type="button" class="btn-sm" onclick="applyRecommendedPrice()" style="background-color: #FFB627; color: #1E2A2E;">
                            Use This Price &rarr;
                        </button>
                    </div>
                </div>

                <div class="form-group" style="margin-top: 14px;">
                    <label for="asking_price_per_kg">Final Asking Price (PHP per kg):*</label>
                    <input type="number" id="asking_price_per_kg" name="asking_price_per_kg" class="form-control" step="0.01" min="0.01" placeholder="e.g. 65.00" required style="font-size: 1.1rem; font-weight: 700; color: #0B3C49; max-width: 320px;">
                    <small class="help-text">This is the public asking price published to wholesale commercial buyers.</small>
                </div>
            </div>

            <!-- Section 3: Logistics & Delivery Terms -->
            <div class="card">
                <h3>3. Logistics &amp; Delivery Terms</h3>
                <div class="form-group">
                    <label>Freight / Transportation Option:*</label>
                    <div class="radio-option-group">
                        <label class="radio-label">
                            <input type="radio" name="is_transportation_avail" value="1" checked>
                            <span>Transportation is provided / arranged by seller</span>
                        </label>
                        <label class="radio-label">
                            <input type="radio" name="is_transportation_avail" value="0">
                            <span>Buyer pickup required at farm gate</span>
                        </label>
                    </div>
                </div>
            </div>

            <div style="margin-top: 24px; margin-bottom: 40px; display: flex; gap: 16px; align-items: center;">
                <button type="submit" class="btn-primary" style="padding: 12px 28px; font-size: 1rem;">
                    Publish Listing to Marketplace &rarr;
                </button>
                <a href="my_listings.php" class="btn-text">Cancel and Return to My Listings</a>
            </div>
        </form>
    <?php endif; ?>

    <footer class="site-footer">
        <p><small>&copy; <?= date('Y'); ?> CropDirect Commercial Sales</small></p>
    </footer>

    <script>
        const breakevenPerKg = <?= json_encode($breakevenCostPerKg); ?>;

        function calculateListingPrice() {
            const qty = parseFloat(document.getElementById('quantity_kg')?.value) || 0;
            const profit = parseFloat(document.getElementById('desired_profit')?.value) || 0;

            const costAllocated = qty * breakevenPerKg;
            const targetReturn = costAllocated + profit;
            let recPrice = 0;
            if (qty > 0) {
                recPrice = targetReturn / qty;
            }

            const dispCost = document.getElementById('disp_allocated_cost');
            const dispReturn = document.getElementById('disp_target_return');
            const dispPrice = document.getElementById('disp_rec_price');

            if (dispCost) dispCost.textContent = 'PHP ' + costAllocated.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
            if (dispReturn) dispReturn.textContent = 'PHP ' + targetReturn.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
            if (dispPrice) dispPrice.textContent = 'PHP ' + recPrice.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' / kg';

            return recPrice;
        }

        function applyRecommendedPrice() {
            const price = calculateListingPrice();
            if (price > 0) {
                document.getElementById('asking_price_per_kg').value = price.toFixed(2);
            }
        }

        function onStockChange(stockId) {
            if (stockId) {
                window.location.href = 'post_listing.php?stock_id=' + stockId;
            }
        }

        document.getElementById('quantity_kg')?.addEventListener('input', calculateListingPrice);
        document.getElementById('desired_profit')?.addEventListener('input', calculateListingPrice);

        // Run once on load
        calculateListingPrice();
    </script>
    </main></div>
</body>
</html>
