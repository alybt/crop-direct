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
    <title>CropDirect - Post Marketplace Listing</title>
</head>
<body>
    <h1>Post Marketplace Listing Based on Farming Cycle</h1>
    <?php render_nav('../'); ?>

    <p>
        <a href="index.php">&larr; Back to Seller Dashboard</a> | 
        <a href="my_listings.php">Manage My Active Listings</a> | 
        <a href="cycles.php">View Farming Cycles</a>
    </p>

    <h2>Create Produce Listing from Cycle Harvest</h2>
    <p>
        Publish your harvested mango stock to the commercial marketplace. 
        Here in the listing area, calculate your <strong>Recommended Asking Price</strong> based on your accumulated cycle expenses and desired profit.
    </p>

    <?php if ($availableStocks->isEmpty()): ?>
        <div style="background-color: #fffaf0; border: 1px solid #ecc94b; padding: 16px; max-width: 700px;">
            <h3>No Harvested Stock Available for Listing</h3>
            <p>You need to record harvested mangoes for your cycle before posting a listing.</p>
            <p>
                <?php if ($cycleId > 0): ?>
                    <a href="cycle_details.php?id=<?= $cycleId; ?>#harvest-section"><strong>&rarr; Go to Cycle #<?= $cycleId; ?> to Record Harvest per Grade &rarr;</strong></a>
                <?php else: ?>
                    <a href="harvest_breakdown.php"><strong>&rarr; Record Seasonal Harvest Breakdown &rarr;</strong></a>
                <?php endif; ?>
            </p>
        </div>
    <?php else: ?>
        <form method="POST" action="post_listing.php" id="listingForm">
            <input type="hidden" name="action" value="create_listing">

            <fieldset style="max-width: 800px;">
                <legend><strong>1. Select Harvested Stock Lot (Cycle &amp; Grade)</strong></legend>

                <p>
                    <label for="stock_id"><strong>Harvested Stock Lot:*</strong></label><br>
                    <select id="stock_id" name="stock_id" required onchange="onStockChange(this.value)" style="font-size: 1.05em; padding: 4px; width: 100%; max-width: 700px;">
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
                </p>

                <?php if ($selectedStock): ?>
                    <div id="cycle_info_box" style="background-color: #ebf8fa; border: 1px solid #81e6d9; padding: 12px; margin-top: 10px;">
                        <strong>Selected Cycle #<?= $selectedStock->cycle_id; ?> Economics:</strong>
                        <ul style="margin: 6px 0 0 18px; padding: 0;">
                            <li>Crop: <strong><?= htmlspecialchars($selectedStock->cycle->crop->crop_name ?? 'Mango Tree', ENT_QUOTES, 'UTF-8'); ?></strong> (<?= $selectedStock->cycle->tree_count ? number_format($selectedStock->cycle->tree_count) . ' trees' : 'Tree count not set'; ?>)</li>
                            <li>Grade: <strong><?= htmlspecialchars($selectedStock->quality_grade ?? 'Standard', ENT_QUOTES, 'UTF-8'); ?></strong></li>
                            <li>Total Logged Expenses for Cycle: <strong>PHP <?= number_format($cycleExpensesTotal, 2); ?></strong></li>
                            <li>Total Harvested Volume across grades: <strong><?= number_format($cycleHarvestedTotal, 2); ?> kg</strong></li>
                            <li>Breakeven Cost of Production: <strong style="color: #b7791f;">PHP <?= number_format($breakevenCostPerKg, 2); ?> / kg</strong></li>
                        </ul>
                    </div>
                <?php endif; ?>
            </fieldset>

            <br>

            <!-- 2. Listing Volume & Desired Profit Pricing Calculator -->
            <fieldset style="max-width: 800px; background-color: #f7fafc; border: 2px solid #cbd5e0; padding: 16px;">
                <legend><strong>2. Desired Profit &amp; Price Derivation</strong></legend>

                <p>
                    <label for="quantity_kg"><strong>Quantity to List for Sale (Kilograms):*</strong></label><br>
                    <input type="number" id="quantity_kg" name="quantity_kg" step="0.01" min="1" placeholder="e.g. 500.00" value="<?= $selectedStock ? (float)$selectedStock->quantity_remaining_kg : ''; ?>" required style="font-size: 1.1em; padding: 4px;">
                    <br>
                    <small>Maximum available in this lot: <span id="max_kg_display"><?= $selectedStock ? number_format((float)$selectedStock->quantity_remaining_kg, 2) : '0'; ?></span> kg</small>
                </p>

                <p>
                    <label for="desired_profit"><strong>Desired Net Profit for this Listing (PHP):</strong></label><br>
                    <input type="number" id="desired_profit" name="desired_profit" step="0.01" min="0" placeholder="e.g. 25000.00" value="<?= $existingCycleTargetProfit > 0 ? $existingCycleTargetProfit : ''; ?>" style="font-size: 1.1em; padding: 4px;">
                    <br>
                    <small>Enter the profit you want to make on this sale. Our pricing calculator will derive your recommended asking price per kg.</small>
                </p>

                <!-- Live Pricing Derivation Box -->
                <div style="background-color: white; border: 1px solid #cbd5e0; padding: 12px; margin: 12px 0;">
                    <h4 style="margin: 0 0 8px 0;">Live Price Derivation:</h4>
                    <p style="margin: 4px 0;">Allocated Cost of Production: <strong id="disp_allocated_cost">PHP 0.00</strong></p>
                    <p style="margin: 4px 0;">Target Total Gross Return: <strong id="disp_target_return">PHP 0.00</strong></p>
                    <p style="margin: 6px 0; font-size: 1.1em;">
                        Recommended Asking Price: 
                        <strong id="disp_rec_price" style="color: #276749; font-size: 1.15em;">PHP 0.00 / kg</strong>
                        &nbsp;
                        <button type="button" onclick="applyRecommendedPrice()" style="cursor: pointer; padding: 4px 10px; font-weight: bold;">
                            Use This Price &rarr;
                        </button>
                    </p>
                </div>

                <p>
                    <label for="asking_price_per_kg"><strong>Final Asking Price (PHP per kg):*</strong></label><br>
                    <input type="number" id="asking_price_per_kg" name="asking_price_per_kg" step="0.01" min="0.01" placeholder="e.g. 65.00" required style="font-size: 1.15em; font-weight: bold; padding: 4px; color: #22543d;">
                    <br>
                    <small>This is the public asking price published to wholesale commercial buyers.</small>
                </p>
            </fieldset>

            <br>

            <!-- 3. Logistics -->
            <fieldset style="max-width: 800px;">
                <legend><strong>3. Logistics &amp; Delivery Terms</strong></legend>
                <p>
                    <label><strong>Freight / Transportation Option:</strong></label><br>
                    <label>
                        <input type="radio" name="is_transportation_avail" value="1" checked> Transportation is provided / arranged by seller
                    </label>
                    <br>
                    <label>
                        <input type="radio" name="is_transportation_avail" value="0"> Buyer pickup required at farm gate
                    </label>
                </p>
            </fieldset>

            <br>

            <p>
                <button type="submit" style="padding: 10px 24px; font-size: 1.1em; font-weight: bold; background-color: #2f855a; color: white; border: none; border-radius: 4px; cursor: pointer;">
                    Publish Listing to Marketplace &rarr;
                </button>
            </p>
        </form>
    <?php endif; ?>

    <hr>
    <p><small>&copy; <?= date('Y'); ?> CropDirect Commercial Sales</small></p>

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
</body>
</html>
