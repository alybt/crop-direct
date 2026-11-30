<?php
require_once __DIR__ . '/../init.php';

use App\Models\Stock;
use App\Models\Listing;
use App\Models\Cycle;
use App\Services\ListingCompositionService;
use Illuminate\Validation\ValidationException;

$user = require_role(['manager'], '../');
$stockId = isset($_GET['stock_id']) ? (int)$_GET['stock_id'] : 0;
$cycleId = isset($_GET['cycle_id']) ? (int)$_GET['cycle_id'] : 0;

// Handle Listing Creation
if (($_SERVER['REQUEST_METHOD'] ?? 'GET') === 'POST' && isset($_POST['action']) && $_POST['action'] === 'create_listing') {
    $askingPrice = (float)($_POST['asking_price_per_kg'] ?? 0);
    $isTransportation = (int)($_POST['is_transportation_avail'] ?? 0) === 1;
    $desiredProfitInput = !empty($_POST['desired_profit']) ? (float)$_POST['desired_profit'] : null;
    $components = [];
    foreach (($_POST['components'] ?? []) as $component) {
        $quantity = (float)($component['quantity_kg'] ?? 0);
        if ($quantity <= 0) {
            continue;
        }

        $components[] = [
            'stock_id' => (int)($component['stock_id'] ?? 0),
            'quantity_kg' => $component['quantity_kg'] ?? '',
            'puhunan_per_kg' => $component['puhunan_per_kg'] ?? '',
        ];
    }

    if ($components === []) {
        set_flash('error', "Choose at least one stock lot and enter a positive quantity.");
    } elseif ($askingPrice <= 0) {
        set_flash('error', "Please specify a positive asking price per kilogram.");
    } else {
        try {
            $listing = app(ListingCompositionService::class)->create(
                (int)$user->id,
                $components,
                [
                    'asking_price_per_kg' => $askingPrice,
                    'is_transportation_avail' => $isTransportation,
                    'status' => 'available',
                ],
            );

            if ($desiredProfitInput !== null && $desiredProfitInput > 0) {
                $cycle = $listing->stock->cycle;
                if ($cycle && (float)$cycle->target_profit <= 0) {
                    $cycle->target_profit = $desiredProfitInput;
                    $cycle->save();
                }
            }

            set_flash('success', "Marketplace listing #{$listing->id} for " . number_format((float)$listing->quantity_kg, 2) . " kg published. Source stock and puhunan allocations are saved per lot.");
            header("Location: my_listings.php");
            exit;
        } catch (ValidationException $exception) {
            $errors = $exception->errors();
            $firstError = reset($errors);
            set_flash('error', $firstError[0] ?? 'The listing could not be created.');
        }
    }
}

$availableStocksQuery = Stock::whereHas('cycle', function ($q) use ($user) {
        $q->where('farmer_id', $user->id);
    })
    ->where('quantity_remaining_kg', '>', 0)
    ->with(['cycle.crop', 'cycle.expenses', 'cycle.stocks'])
    ->orderBy('id', 'desc');

$availableStocks = $availableStocksQuery->get();

$selectedStock = $stockId > 0
    ? $availableStocks->firstWhere('id', $stockId)
    : ($cycleId > 0 ? $availableStocks->firstWhere('cycle_id', $cycleId) : $availableStocks->first());

$puhunanPerKg = static function (Stock $stock): float {
    $cycle = $stock->cycle;
    if (!$cycle) {
        return 0.0;
    }

    $cost = (float)$cycle->expenses->sum('amount');
    if ($cost <= 0) {
        $cost = (float)$cycle->total_puhunan;
    }
    $yield = (float)$cycle->stocks->sum('quantity_harvested_kg');

    return $yield > 0 ? round($cost / $yield, 2) : 0.0;
};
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

            <!-- Section 1: Stock Composition -->
            <div class="card">
                <h3>1. Choose source stock lots</h3>
                <p class="help-text">Use one lot for an individual grade listing, or select quantities from multiple lots of the same crop for a mixed listing. Puhunan per kg is prefilled from cycle costs and can be edited.</p>
                <p id="compositionError" class="help-text" role="alert" hidden></p>
                <div class="table-responsive">
                    <table class="data-table">
                        <thead>
                            <tr>
                                <th>Stock / Batch</th>
                                <th>Grade</th>
                                <th>Available (kg)</th>
                                <th>Quantity in listing (kg)</th>
                                <th>Manual puhunan (PHP/kg)</th>
                            </tr>
                        </thead>
                        <tbody>
                            <?php foreach ($availableStocks as $stk): ?>
                                <?php
                                    $cName = $stk->cycle->crop->crop_name ?? 'Crop';
                                    $initialQuantity = $selectedStock && $selectedStock->id === $stk->id
                                        ? (float)$stk->quantity_remaining_kg
                                        : 0;
                                ?>
                                <tr class="component-row" data-crop-id="<?= (int)$stk->cycle->crop_id; ?>">
                                    <td>
                                        <input type="hidden" name="components[<?= $stk->id; ?>][stock_id]" value="<?= $stk->id; ?>">
                                        <strong>Lot #<?= $stk->id; ?></strong><br>
                                        <small>Cycle #<?= $stk->cycle_id; ?> · <?= htmlspecialchars($cName, ENT_QUOTES, 'UTF-8'); ?></small>
                                    </td>
                                    <td><?= htmlspecialchars($stk->quality_grade ?? 'Standard', ENT_QUOTES, 'UTF-8'); ?></td>
                                    <td><?= number_format((float)$stk->quantity_remaining_kg, 2); ?></td>
                                    <td>
                                        <input
                                            type="number"
                                            name="components[<?= $stk->id; ?>][quantity_kg]"
                                            data-quantity
                                            min="0"
                                            max="<?= (float)$stk->quantity_remaining_kg; ?>"
                                            step="0.01"
                                            value="<?= number_format($initialQuantity, 2, '.', ''); ?>"
                                            class="form-control"
                                            aria-label="Quantity from lot <?= $stk->id; ?>"
                                        >
                                    </td>
                                    <td>
                                        <input
                                            type="number"
                                            name="components[<?= $stk->id; ?>][puhunan_per_kg]"
                                            data-puhunan
                                            min="0"
                                            step="0.01"
                                            value="<?= number_format($puhunanPerKg($stk), 2, '.', ''); ?>"
                                            class="form-control"
                                            aria-label="Puhunan per kg for lot <?= $stk->id; ?>"
                                        >
                                    </td>
                                </tr>
                            <?php endforeach; ?>
                        </tbody>
                    </table>
                </div>
            </div>

            <!-- Section 2: Desired Profit Pricing Calculator -->
            <div class="card">
                <h3>2. Desired Profit &amp; Price Derivation</h3>

                <div class="form-grid">
                    <div class="form-group">
                        <label for="desired_profit">Desired Net Profit for this Listing (PHP):</label>
                        <input type="number" id="desired_profit" name="desired_profit" class="form-control" step="0.01" min="0" placeholder="e.g. 25000.00" value="<?= $selectedStock && (float)$selectedStock->cycle->target_profit > 0 ? (float)$selectedStock->cycle->target_profit : ''; ?>">
                        <small class="help-text">Enter desired profit. Pricing calculator will derive recommended price per kg.</small>
                    </div>
                    <div class="form-group">
                        <label>Combined Listing Quantity</label>
                        <strong id="disp_total_quantity">0.00 kg</strong>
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
        function calculateListingPrice() {
            const rows = Array.from(document.querySelectorAll('.component-row'));
            let qty = 0;
            let costAllocated = 0;
            rows.forEach((row) => {
                const quantity = parseFloat(row.querySelector('[data-quantity]')?.value) || 0;
                const puhunanPerKg = parseFloat(row.querySelector('[data-puhunan]')?.value) || 0;
                qty += quantity;
                costAllocated += quantity * puhunanPerKg;
            });
            const profit = parseFloat(document.getElementById('desired_profit')?.value) || 0;

            const targetReturn = costAllocated + profit;
            let recPrice = 0;
            if (qty > 0) {
                recPrice = targetReturn / qty;
            }

            const dispCost = document.getElementById('disp_allocated_cost');
            const dispReturn = document.getElementById('disp_target_return');
            const dispPrice = document.getElementById('disp_rec_price');
            const dispQuantity = document.getElementById('disp_total_quantity');

            if (dispCost) dispCost.textContent = 'PHP ' + costAllocated.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
            if (dispReturn) dispReturn.textContent = 'PHP ' + targetReturn.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
            if (dispPrice) dispPrice.textContent = 'PHP ' + recPrice.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' / kg';
            if (dispQuantity) dispQuantity.textContent = qty.toFixed(2) + ' kg';

            return recPrice;
        }

        function applyRecommendedPrice() {
            const price = calculateListingPrice();
            if (price > 0) {
                document.getElementById('asking_price_per_kg').value = price.toFixed(2);
            }
        }

        document.querySelectorAll('[data-quantity], [data-puhunan]').forEach((input) => {
            input.addEventListener('input', calculateListingPrice);
        });
        document.getElementById('desired_profit')?.addEventListener('input', calculateListingPrice);

        document.getElementById('listingForm')?.addEventListener('submit', (event) => {
            const selectedRows = Array.from(document.querySelectorAll('.component-row'))
                .filter((row) => (parseFloat(row.querySelector('[data-quantity]')?.value) || 0) > 0);
            const cropIds = new Set(selectedRows.map((row) => row.dataset.cropId));
            const error = document.getElementById('compositionError');

            if (selectedRows.length === 0 || cropIds.size > 1) {
                event.preventDefault();
                error.hidden = false;
                error.textContent = selectedRows.length === 0
                    ? 'Choose at least one source lot and enter a positive quantity.'
                    : 'A mixed listing can only combine lots from the same crop.';
                error.scrollIntoView({ behavior: 'smooth', block: 'center' });
            } else {
                error.hidden = true;
                error.textContent = '';
            }
        });

        // Run once on load
        calculateListingPrice();
    </script>
    </main></div>
</body>
</html>
