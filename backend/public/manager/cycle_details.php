<?php
require_once __DIR__ . '/../init.php';

use App\Models\Crop;
use App\Models\Cycle;
use App\Models\CycleCalculator;
use App\Models\Expense;
use App\Models\Worker;
use App\Models\Stock;

$user = require_role(['manager'], '../');
$cycleId = isset($_GET['id']) ? (int)$_GET['id'] : 0;

$cycle = Cycle::where('id', $cycleId)
    ->where(function ($q) use ($user) {
        if ($user->role !== 'admin') {
            $q->where('farmer_id', $user->id);
        }
    })
    ->with([
        'crop',
        'farmer',
        'calculator',
        'expenses.worker',
        'stocks.listings.offers.buyer',
        'stocks.localBuys'
    ])
    ->first();

if (!$cycle) {
    set_flash('error', "Cycle #{$cycleId} not found or you do not have permission to view it.");
    header("Location: cycles.php");
    exit;
}

// Handle POST actions
if (($_SERVER['REQUEST_METHOD'] ?? 'GET') === 'POST' && isset($_POST['action'])) {
    if ($_POST['action'] === 'update_status') {
        $newStatus = trim($_POST['status'] ?? '');
        $validStatuses = ['active', 'planned', 'harvested', 'completed', 'cancelled'];
        if (in_array($newStatus, $validStatuses, true)) {
            $cycle->status = $newStatus;
            $cycle->save();
            set_flash('success', "Cycle status updated to " . strtoupper($newStatus) . ".");
        } else {
            set_flash('error', "Invalid status specified.");
        }
    } elseif ($_POST['action'] === 'log_quick_expense') {
        // Log expense for different things
        $category = trim($_POST['category'] ?? '');
        $amount = (float)($_POST['amount'] ?? 0);
        $workerId = !empty($_POST['worker_id']) ? (int)$_POST['worker_id'] : null;
        $expenseDate = $_POST['expense_date'] ?: date('Y-m-d');

        if (empty($category) || $amount <= 0) {
            set_flash('error', "Please select a category and specify a positive expense amount.");
        } else {
            Expense::create([
                'cycle_id' => $cycle->id,
                'category' => $category,
                'worker_id' => $workerId,
                'amount' => $amount,
                'expense_date' => $expenseDate,
                'input_date' => now(),
            ]);

            // Keep cycle's total_puhunan updated dynamically
            $cycle->total_puhunan = (float)$cycle->total_puhunan + $amount;
            $cycle->save();

            set_flash('success', "Production expense of PHP " . number_format($amount, 2) . " ({$category}) recorded.");
        }
    } elseif ($_POST['action'] === 'add_harvest_grade') {
        // Add how many harvested per grade in this cycle
        $qualityGrade = trim($_POST['quality_grade'] ?? 'Class A');
        $quantityKg = (float)($_POST['quantity_harvested_kg'] ?? 0);
        $markHarvested = (int)($_POST['mark_cycle_harvested'] ?? 0) === 1;

        if ($quantityKg <= 0) {
            set_flash('error', "Please enter a valid harvest volume in kilograms.");
        } else {
            $stock = Stock::create([
                'cycle_id' => $cycle->id,
                'quantity_harvested_kg' => $quantityKg,
                'quantity_remaining_kg' => $quantityKg,
                'quality_grade' => $qualityGrade,
            ]);

            if ($markHarvested) {
                $cycle->status = 'harvested';
                $cycle->save();
            }

            set_flash('success', "Harvest entry recorded: " . number_format($quantityKg, 2) . " kg of {$qualityGrade} added to this cycle!");
        }
    } elseif ($_POST['action'] === 'set_desired_profit') {
        // Set desired profit near cycle end or before listing
        $desiredProfit = (float)($_POST['desired_profit'] ?? 0);
        $cycle->target_profit = $desiredProfit;
        $cycle->save();

        $totalExp = (float)$cycle->expenses()->sum('amount');
        if ($totalExp <= 0) {
            $totalExp = (float)$cycle->total_puhunan;
        }

        $totalHarvested = (float)$cycle->stocks()->sum('quantity_harvested_kg');
        $calcYield = ($totalHarvested > 0) ? $totalHarvested : (float)($cycle->calculator->expected_yield_kg ?? 0);

        $targetPrice = ($calcYield > 0 && ($totalExp + $desiredProfit) > 0) ? round(($totalExp + $desiredProfit) / $calcYield, 2) : null;
        $projectedRoi = ($totalExp > 0) ? round(($desiredProfit / $totalExp) * 100, 2) : 0;
        $projectedRoiClamped = min(999.99, max(-999.99, $projectedRoi));

        if (!$cycle->calculator) {
            CycleCalculator::create([
                'cycle_id' => $cycle->id,
                'desired_profit' => $desiredProfit,
                'expected_yield_kg' => $calcYield,
                'target_selling_price_per_kg' => $targetPrice,
                'projected_roi_percentage' => $projectedRoiClamped,
                'created_at' => now(),
            ]);
        } else {
            $cycle->calculator->desired_profit = $desiredProfit;
            if ($calcYield > 0) {
                $cycle->calculator->expected_yield_kg = $calcYield;
            }
            $cycle->calculator->target_selling_price_per_kg = $targetPrice;
            $cycle->calculator->projected_roi_percentage = $projectedRoiClamped;
            $cycle->calculator->save();
        }

        set_flash('success', "Desired profit target of PHP " . number_format($desiredProfit, 2) . " saved! Recommended target price: PHP " . number_format((float)$targetPrice, 2) . "/kg.");
    }

    header("Location: cycle_details.php?id={$cycle->id}");
    exit;
}

$workers = Worker::orderBy('name', 'asc')->get();

$calc = $cycle->calculator;
$expenses = $cycle->expenses->sortByDesc('expense_date');
$totalLoggedExpenses = (float)$expenses->sum('amount');

// Stocks and harvest per grade
$stocks = $cycle->stocks->sortByDesc('id');
$totalHarvestedKg = (float)$stocks->sum('quantity_harvested_kg');
$totalRemainingKg = (float)$stocks->sum('quantity_remaining_kg');
$expectedYieldKg = $calc ? (float)$calc->expected_yield_kg : 0;

// Mango Tree specifics
$treeCount = $cycle->tree_count ?: 0;
$avgKgPerTree = ($treeCount > 0 && $totalHarvestedKg > 0) ? round($totalHarvestedKg / $treeCount, 1) : 0;
$expectedKgPerTree = ($treeCount > 0 && $expectedYieldKg > 0) ? round($expectedYieldKg / $treeCount, 1) : 0;

// Economics: cost of production per kg
$effectiveVolume = $totalHarvestedKg > 0 ? $totalHarvestedKg : $expectedYieldKg;
$costOfProductionPerKg = ($effectiveVolume > 0 && $totalLoggedExpenses > 0) ? ($totalLoggedExpenses / $effectiveVolume) : 0;

$desiredProfit = (float)$cycle->target_profit;
$recommendedSellingPricePerKg = ($effectiveVolume > 0 && ($totalLoggedExpenses + $desiredProfit) > 0) 
    ? (($totalLoggedExpenses + $desiredProfit) / $effectiveVolume) 
    : 0;

$projectedRoi = ($totalLoggedExpenses > 0 && $desiredProfit > 0) 
    ? round(($desiredProfit / $totalLoggedExpenses) * 100, 2) 
    : ($calc ? (float)$calc->projected_roi_percentage : 0);

// Days calculation and near-end check
$todayTime = strtotime(date('Y-m-d'));
$endTime = $cycle->date_to ? strtotime((string)$cycle->date_to) : null;
$daysRemaining = $endTime ? (int)ceil(($endTime - $todayTime) / 86400) : null;
$isNearEnd = ($daysRemaining !== null && $daysRemaining <= 30) || in_array($cycle->status, ['harvested', 'completed'], true);

// Category Breakdown of Expenses
$expensesByCategory = $expenses->groupBy('category')->map(function ($items) {
    return $items->sum('amount');
});

// Stocks breakdown by quality grade
$harvestByGrade = $stocks->groupBy('quality_grade')->map(function ($gradeStocks) {
    return [
        'harvested' => $gradeStocks->sum('quantity_harvested_kg'),
        'remaining' => $gradeStocks->sum('quantity_remaining_kg'),
        'stock_ids' => $gradeStocks->pluck('id')->all(),
    ];
});
?>
<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <title>CropDirect - Mango Tree Cycle #<?= $cycle->id; ?> Management</title>
</head>
<body>
    <h1>Mango Tree Production Cycle #<?= $cycle->id; ?></h1>
    <?php render_nav('../'); ?>

    <p>
        <a href="index.php">&larr; Back to Seller Dashboard</a> | 
        <a href="cycles.php">&larr; View All Farming Cycles</a> | 
        <a href="add_cycle.php">+ Add New Cycle</a> | 
        <a href="log_puhunan.php?cycle_id=<?= $cycle->id; ?>">+ Log Expenses</a> | 
        <a href="harvest_breakdown.php?cycle_id=<?= $cycle->id; ?>">+ Harvest Breakdown</a>
    </p>

    <!-- Cycle Header & Snapshot -->
    <div style="background-color: #f7fafc; border: 1px solid #cbd5e0; padding: 16px; margin-bottom: 20px;">
        <h2 style="margin-top: 0;">
            🥭 <?= htmlspecialchars($cycle->crop->crop_name ?? 'Mango Tree', ENT_QUOTES, 'UTF-8'); ?> Orchard Block
            <span style="font-size: 0.7em; color: #4a5568;">(Cycle #<?= $cycle->id; ?>)</span>
        </h2>
        <p style="font-size: 1.1em; margin: 4px 0;">
            <strong>Status:</strong> 
            <span style="padding: 2px 8px; background-color: #e2e8f0; border-radius: 4px; font-weight: bold;">
                <?= strtoupper(htmlspecialchars($cycle->status ?? 'ACTIVE', ENT_QUOTES, 'UTF-8')); ?>
            </span>
            &nbsp;|&nbsp;
            <strong>Trees in Grove:</strong> 
            <span style="color: #276749; font-weight: bold;">
                <?= $treeCount > 0 ? number_format($treeCount) . ' Mango Trees' : 'Not specified'; ?>
            </span>
            &nbsp;|&nbsp;
            <strong>Timeline:</strong> 
            <?= htmlspecialchars((string)$cycle->date_from, ENT_QUOTES, 'UTF-8'); ?> &rarr; <?= htmlspecialchars((string)$cycle->date_to, ENT_QUOTES, 'UTF-8'); ?>
            (<?= $cycle->duration_days ? $cycle->duration_days . ' days total' : 'N/A'; ?>)
            <?php if ($daysRemaining !== null): ?>
                &nbsp;|&nbsp;
                <strong>Maturity Countdown:</strong> 
                <?php if ($daysRemaining > 0): ?>
                    <span style="color: #2b6cb0; font-weight: bold;"><?= $daysRemaining; ?> days until harvest</span>
                <?php elseif ($daysRemaining === 0): ?>
                    <span style="color: #c53030; font-weight: bold;">Harvest date is TODAY</span>
                <?php else: ?>
                    <span style="color: #718096;"><?= abs($daysRemaining); ?> days past harvest date</span>
                <?php endif; ?>
            <?php endif; ?>
        </p>

        <form method="POST" action="cycle_details.php?id=<?= $cycle->id; ?>" style="margin-top: 10px;">
            <input type="hidden" name="action" value="update_status">
            <label for="status"><strong>Quick Update Status:</strong></label>
            <select id="status" name="status" onchange="this.form.submit()">
                <option value="active" <?= $cycle->status === 'active' ? 'selected' : ''; ?>>Active (Flowering / Fruit Care in Progress)</option>
                <option value="planned" <?= $cycle->status === 'planned' ? 'selected' : ''; ?>>Planned (Pre-flower Induction)</option>
                <option value="harvested" <?= $cycle->status === 'harvested' ? 'selected' : ''; ?>>Harvested (Harvest Complete / Ready for Sale)</option>
                <option value="completed" <?= $cycle->status === 'completed' ? 'selected' : ''; ?>>Completed (Fully Sold / Season Finished)</option>
                <option value="cancelled" <?= $cycle->status === 'cancelled' ? 'selected' : ''; ?>>Cancelled</option>
            </select>
        </form>
    </div>

    <!-- Cycle Key Metrics -->
    <table border="1" cellpadding="6" cellspacing="0" style="width: 100%; max-width: 950px; text-align: center;">
        <thead style="background-color: #edf2f7;">
            <tr>
                <th>Mango Trees</th>
                <th>Expected Yield</th>
                <th>Total Harvested (Actual)</th>
                <th>Logged Expenses (Puhunan)</th>
                <th>Cost / kg (Breakeven)</th>
                <th>Desired Profit</th>
                <th>Target Asking Price</th>
            </tr>
        </thead>
        <tbody>
            <tr>
                <td><strong><?= $treeCount > 0 ? number_format($treeCount) : '-'; ?></strong></td>
                <td><?= $expectedYieldKg > 0 ? number_format($expectedYieldKg, 2) . ' kg' : 'Not set'; ?></td>
                <td><strong style="color: #276749;"><?= number_format($totalHarvestedKg, 2); ?> kg</strong></td>
                <td><strong>PHP <?= number_format($totalLoggedExpenses, 2); ?></strong></td>
                <td><?= $costOfProductionPerKg > 0 ? 'PHP ' . number_format($costOfProductionPerKg, 2) . ' / kg' : 'Awaiting data'; ?></td>
                <td>
                    <?php if ($desiredProfit > 0): ?>
                        <strong style="color: #2b6cb0;">PHP <?= number_format($desiredProfit, 2); ?></strong>
                    <?php else: ?>
                        <span style="color: #718096; font-style: italic;">Set near harvest &darr;</span>
                    <?php endif; ?>
                </td>
                <td>
                    <?php if ($recommendedSellingPricePerKg > 0): ?>
                        <strong style="color: #2f855a;">PHP <?= number_format($recommendedSellingPricePerKg, 2); ?> / kg</strong>
                    <?php else: ?>
                        <span style="color: #718096;">-</span>
                    <?php endif; ?>
                </td>
            </tr>
        </tbody>
    </table>

    <hr>

    <!-- SECTION 1: EXPENSES FOR DIFFERENT THINGS -->
    <h2>1. Expenses for Different Things (Accumulated Puhunan)</h2>
    <p>
        Production expenses for your mango orchard are tracked separately as they occur across the season.
        Total logged so far: <strong>PHP <?= number_format($totalLoggedExpenses, 2); ?></strong>.
    </p>

    <?php if ($expensesByCategory->isNotEmpty()): ?>
        <h3>Expense Breakdown by Production Category:</h3>
        <table border="1" cellpadding="5" cellspacing="0" style="max-width: 650px;">
            <thead style="background-color: #edf2f7;">
                <tr>
                    <th>Mango Farm Cost Item</th>
                    <th>Subtotal (PHP)</th>
                    <th>% of Total Costs</th>
                </tr>
            </thead>
            <tbody>
                <?php foreach ($expensesByCategory as $catName => $catTotal): ?>
                    <tr>
                        <td><strong><?= htmlspecialchars($catName, ENT_QUOTES, 'UTF-8'); ?></strong></td>
                        <td>PHP <?= number_format((float)$catTotal, 2); ?></td>
                        <td><?= $totalLoggedExpenses > 0 ? round(((float)$catTotal / $totalLoggedExpenses) * 100, 1) : 0; ?>%</td>
                    </tr>
                <?php endforeach; ?>
            </tbody>
        </table>
        <br>
    <?php endif; ?>

    <!-- Fast Log Expense Form -->
    <fieldset style="max-width: 900px; background-color: #f7fafc; padding: 12px;">
        <legend><strong>+ Log an Expense for this Cycle</strong></legend>
        <form method="POST" action="cycle_details.php?id=<?= $cycle->id; ?>">
            <input type="hidden" name="action" value="log_quick_expense">
            <p>
                <label for="category"><strong>Cost Item:*</strong></label><br>
                <select id="category" name="category" required style="font-size: 1em; padding: 4px;">
                    <option value="">-- Select Mango Production Expense --</option>
                    <option value="Flower Inducer & Spraying">Flower Inducer &amp; Spraying (Potassium Nitrate / Paclobutrazol)</option>
                    <option value="Fruit Bagging Materials & Labor">Fruit Bagging Materials &amp; Labor (Pest protection)</option>
                    <option value="Fertilizer & Soil Nutrients">Fertilizer &amp; Foliar Nutrients (Organic / 14-14-14)</option>
                    <option value="Pest & Disease Control">Pest &amp; Anthracnose Control (Fruit fly / Cecid fly spray)</option>
                    <option value="Tree Pruning & Orchard Maintenance">Tree Pruning &amp; Orchard Sanitation Labor</option>
                    <option value="Irrigation & Fuel">Irrigation Water Pump &amp; Fuel</option>
                    <option value="Labor - Harvesting & Crates">Labor - Harvesting &amp; Crating / Bamboo Poles</option>
                    <option value="Farm Logistics & Transport">Farm Logistics &amp; Transport to Warehouse</option>
                    <option value="Miscellaneous Overhead">General Overhead / Supplies</option>
                </select>
            </p>
            <p>
                <label for="amount"><strong>Amount (PHP):*</strong></label><br>
                <input type="number" id="amount" name="amount" step="0.01" min="1" placeholder="e.g. 5000.00" required style="padding: 4px;">
            </p>
            <p>
                <label for="worker_id">Assignee / Farm Worker (Optional):</label><br>
                <select id="worker_id" name="worker_id">
                    <option value="">-- No Worker Assigned / Direct Purchase --</option>
                    <?php foreach ($workers as $w): ?>
                        <option value="<?= $w->id; ?>"><?= htmlspecialchars($w->name, ENT_QUOTES, 'UTF-8'); ?></option>
                    <?php endforeach; ?>
                </select>
            </p>
            <p>
                <label for="expense_date">Date of Expense:*</label><br>
                <input type="date" id="expense_date" name="expense_date" value="<?= date('Y-m-d'); ?>" required>
            </p>
            <p>
                <button type="submit" style="font-weight: bold; padding: 6px 16px; cursor: pointer;">+ Record Expense Entry</button>
                &nbsp;|&nbsp;
                <a href="log_puhunan.php?cycle_id=<?= $cycle->id; ?>">Open Full Expense Log Page &rarr;</a>
            </p>
        </form>
    </fieldset>

    <?php if ($expenses->isNotEmpty()): ?>
        <br>
        <details>
            <summary style="cursor: pointer; font-weight: bold;">View All <?= $expenses->count(); ?> Logged Expense Transactions &darr;</summary>
            <br>
            <table border="1" cellpadding="5" cellspacing="0" style="max-width: 800px;">
                <thead style="background-color: #edf2f7;">
                    <tr>
                        <th>Date</th>
                        <th>Category</th>
                        <th>Worker</th>
                        <th>Amount (PHP)</th>
                    </tr>
                </thead>
                <tbody>
                    <?php foreach ($expenses as $exp): ?>
                        <tr>
                            <td><?= htmlspecialchars((string)$exp->expense_date, ENT_QUOTES, 'UTF-8'); ?></td>
                            <td><?= htmlspecialchars($exp->category ?? 'General', ENT_QUOTES, 'UTF-8'); ?></td>
                            <td><?= htmlspecialchars($exp->worker->name ?? 'None / Farm Overhead', ENT_QUOTES, 'UTF-8'); ?></td>
                            <td>PHP <?= number_format((float)$exp->amount, 2); ?></td>
                        </tr>
                    <?php endforeach; ?>
                </tbody>
            </table>
        </details>
    <?php endif; ?>

    <hr id="harvest-section">

    <!-- SECTION 2: HARVEST PER GRADE IN THIS CYCLE -->
    <h2>2. Harvest Breakdown by Quality Grade for this Cycle</h2>
    <p>
        Record and manage how many kilograms of mangoes were harvested per quality grade for this cycle.
    </p>

    <!-- Harvest Summary by Grade -->
    <table border="1" cellpadding="6" cellspacing="0" style="width: 100%; max-width: 850px;">
        <thead style="background-color: #edf2f7;">
            <tr>
                <th>Mango Quality Grade</th>
                <th>Total Harvested (kg)</th>
                <th>Remaining in Stock (kg)</th>
                <th>Marketplace Listing Action</th>
            </tr>
        </thead>
        <tbody>
            <tr>
                <td><strong>Class A - Export / Premium Grade</strong><br><small>Large/Medium, blemish-free table fruit</small></td>
                <td><?= isset($harvestByGrade['Class A']) ? number_format((float)$harvestByGrade['Class A']['harvested'], 2) . ' kg' : '0.00 kg'; ?></td>
                <td><strong><?= isset($harvestByGrade['Class A']) ? number_format((float)$harvestByGrade['Class A']['remaining'], 2) . ' kg' : '0.00 kg'; ?></strong></td>
                <td>
                    <?php if (isset($harvestByGrade['Class A']) && (float)$harvestByGrade['Class A']['remaining'] > 0): ?>
                        <a href="post_listing.php?stock_id=<?= $harvestByGrade['Class A']['stock_ids'][0]; ?>&cycle_id=<?= $cycle->id; ?>" style="font-weight: bold; color: #2b6cb0;">
                            + Post Listing from Class A &rarr;
                        </a>
                    <?php else: ?>
                        <span style="color: #718096;">None available to list</span>
                    <?php endif; ?>
                </td>
            </tr>
            <tr>
                <td><strong>Class B - Standard Commercial Grade</strong><br><small>Supermarket &amp; local wholesale grade</small></td>
                <td><?= isset($harvestByGrade['Class B']) ? number_format((float)$harvestByGrade['Class B']['harvested'], 2) . ' kg' : '0.00 kg'; ?></td>
                <td><strong><?= isset($harvestByGrade['Class B']) ? number_format((float)$harvestByGrade['Class B']['remaining'], 2) . ' kg' : '0.00 kg'; ?></strong></td>
                <td>
                    <?php if (isset($harvestByGrade['Class B']) && (float)$harvestByGrade['Class B']['remaining'] > 0): ?>
                        <a href="post_listing.php?stock_id=<?= $harvestByGrade['Class B']['stock_ids'][0]; ?>&cycle_id=<?= $cycle->id; ?>" style="font-weight: bold; color: #2b6cb0;">
                            + Post Listing from Class B &rarr;
                        </a>
                    <?php else: ?>
                        <span style="color: #718096;">None available to list</span>
                    <?php endif; ?>
                </td>
            </tr>
            <tr>
                <td><strong>Class C - Processing / Industrial Grade</strong><br><small>For dried mango, purée, juice, candies</small></td>
                <td><?= isset($harvestByGrade['Class C']) ? number_format((float)$harvestByGrade['Class C']['harvested'], 2) . ' kg' : '0.00 kg'; ?></td>
                <td><strong><?= isset($harvestByGrade['Class C']) ? number_format((float)$harvestByGrade['Class C']['remaining'], 2) . ' kg' : '0.00 kg'; ?></strong></td>
                <td>
                    <?php if (isset($harvestByGrade['Class C']) && (float)$harvestByGrade['Class C']['remaining'] > 0): ?>
                        <a href="post_listing.php?stock_id=<?= $harvestByGrade['Class C']['stock_ids'][0]; ?>&cycle_id=<?= $cycle->id; ?>" style="font-weight: bold; color: #2b6cb0;">
                            + Post Listing from Class C &rarr;
                        </a>
                    <?php else: ?>
                        <span style="color: #718096;">None available to list</span>
                    <?php endif; ?>
                </td>
            </tr>
            <?php foreach ($harvestByGrade as $gName => $gData): ?>
                <?php if (!in_array($gName, ['Class A', 'Class B', 'Class C'], true)): ?>
                    <tr>
                        <td><strong><?= htmlspecialchars($gName, ENT_QUOTES, 'UTF-8'); ?></strong></td>
                        <td><?= number_format((float)$gData['harvested'], 2); ?> kg</td>
                        <td><strong><?= number_format((float)$gData['remaining'], 2); ?> kg</strong></td>
                        <td>
                            <?php if ((float)$gData['remaining'] > 0): ?>
                                <a href="post_listing.php?stock_id=<?= $gData['stock_ids'][0]; ?>&cycle_id=<?= $cycle->id; ?>" style="font-weight: bold; color: #2b6cb0;">
                                    + Post Listing &rarr;
                                </a>
                            <?php endif; ?>
                        </td>
                    </tr>
                <?php endif; ?>
            <?php endforeach; ?>
        </tbody>
        <tfoot style="background-color: #f7fafc; font-weight: bold;">
            <tr>
                <td>Total Harvest Volume:</td>
                <td><?= number_format($totalHarvestedKg, 2); ?> kg</td>
                <td><?= number_format($totalRemainingKg, 2); ?> kg</td>
                <td>
                    <?php if ($totalHarvestedKg > 0 && $treeCount > 0): ?>
                        <span>Average: <?= $avgKgPerTree; ?> kg / tree</span>
                    <?php endif; ?>
                </td>
            </tr>
        </tfoot>
    </table>

    <br>

    <!-- Add Harvest Intake Form -->
    <fieldset style="max-width: 900px; background-color: #ebf8fa; border: 2px solid #81e6d9; padding: 12px;">
        <legend><strong>+ Add Harvested Kilograms per Grade for this Cycle</strong></legend>
        <form method="POST" action="cycle_details.php?id=<?= $cycle->id; ?>">
            <input type="hidden" name="action" value="add_harvest_grade">

            <p>
                <label for="quality_grade"><strong>Quality Lot Grade:*</strong></label><br>
                <select id="quality_grade" name="quality_grade" required style="font-size: 1.05em; padding: 4px;">
                    <option value="Class A">Class A - Premium / Export Grade (Large/Medium, blemish-free)</option>
                    <option value="Class B">Class B - Standard Commercial / Supermarket Grade</option>
                    <option value="Class C">Class C - Processing / Industrial Grade (Dried mango, purée)</option>
                    <option value="Organic Certified">Organic Certified Grade</option>
                </select>
            </p>

            <p>
                <label for="quantity_harvested_kg"><strong>Harvested Volume (Kilograms):*</strong></label><br>
                <input type="number" id="quantity_harvested_kg" name="quantity_harvested_kg" step="0.01" min="1" placeholder="e.g. 1500.00" required style="font-size: 1.1em; padding: 4px;">
            </p>

            <p>
                <label>
                    <input type="checkbox" name="mark_cycle_harvested" value="1" <?= $cycle->status === 'harvested' ? 'checked' : ''; ?>>
                    <strong>Update cycle status to "Harvested"</strong>
                </label>
            </p>

            <p>
                <button type="submit" style="padding: 8px 20px; font-weight: bold; background-color: #2b6cb0; color: white; border: none; border-radius: 4px; cursor: pointer;">
                    + Record Harvest Lot for this Grade &rarr;
                </button>
            </p>
        </form>
    </fieldset>

    <hr>

    <!-- SECTION 3: DESIRED PROFIT & PRICING CALCULATOR (NEAR END / LISTING) -->
    <h2>3. Desired Profit &amp; Pricing Calculator (Near Harvest / Listing Stage)</h2>
    <p>
        As requested, desired profit is not asked until the cycle is near its end or ready for listing.
        Now that production costs and harvest volumes are established, enter your target profit below to compute your recommended asking price.
    </p>

    <div style="background-color: #f7fafc; border: 2px solid #cbd5e0; padding: 16px; max-width: 850px;">
        <table border="1" cellpadding="6" cellspacing="0" style="width: 100%; background-color: white;">
            <tr>
                <th style="width: 50%; text-align: left;">Total Production Expenses Incurred:</th>
                <td><strong>PHP <?= number_format($totalLoggedExpenses, 2); ?></strong></td>
            </tr>
            <tr>
                <th style="text-align: left;">Effective Volume Base (Actual or Expected):</th>
                <td><?= number_format($effectiveVolume, 2); ?> kg (<?= $totalHarvestedKg > 0 ? 'Actual Harvested' : 'Expected Yield'; ?>)</td>
            </tr>
            <tr>
                <th style="text-align: left;">Cost of Production per kg (Breakeven Price):</th>
                <td style="font-weight: bold; color: #b7791f;">
                    <?= $costOfProductionPerKg > 0 ? 'PHP ' . number_format($costOfProductionPerKg, 2) . ' / kg' : 'PHP 0.00 / kg'; ?>
                </td>
            </tr>
            <tr>
                <th style="text-align: left;">Current Desired Net Profit:</th>
                <td style="font-weight: bold; color: #2b6cb0;">
                    PHP <?= number_format($desiredProfit, 2); ?>
                </td>
            </tr>
            <tr>
                <th style="text-align: left;">Recommended Target Asking Price:</th>
                <td style="font-weight: bold; color: #22543d; font-size: 1.15em;">
                    <?= $recommendedSellingPricePerKg > 0 ? 'PHP ' . number_format($recommendedSellingPricePerKg, 2) . ' / kg' : 'Enter desired profit below'; ?>
                </td>
            </tr>
            <tr>
                <th style="text-align: left;">Projected Return on Investment (ROI):</th>
                <td>
                    <strong style="color: #276749; font-size: 1.1em;"><?= number_format((float)$projectedRoi, 2); ?>%</strong>
                </td>
            </tr>
        </table>

        <br>

        <form method="POST" action="cycle_details.php?id=<?= $cycle->id; ?>">
            <input type="hidden" name="action" value="set_desired_profit">
            <p>
                <label for="desired_profit"><strong>Set or Update Desired Net Profit Target (PHP):*</strong></label><br>
                <input type="number" id="desired_profit" name="desired_profit" step="0.01" min="0" placeholder="e.g. 50000.00" value="<?= $desiredProfit > 0 ? htmlspecialchars((string)$desiredProfit, ENT_QUOTES, 'UTF-8') : ''; ?>" required style="font-size: 1.1em; padding: 4px;">
                <button type="submit" style="padding: 6px 16px; font-weight: bold; cursor: pointer;">Save Desired Profit Target</button>
            </p>
            <small>Formula: Recommended Price / kg = (Total Expenses + Desired Profit) / Volume.</small>
        </form>
    </div>

    <hr>

    <!-- SECTION 4: LISTING BASED ON THIS CYCLE -->
    <h2>4. Listings Based on this Cycle</h2>
    <p>
        Commercial listings published to the CropDirect marketplace directly derived from this cycle's harvested mango grades.
    </p>

    <?php
        $cycleListings = $stocks->flatMap->listings;
    ?>
    <p>
        <a href="post_listing.php?cycle_id=<?= $cycle->id; ?>" style="font-weight: bold; font-size: 1.05em; background-color: #2f855a; color: white; padding: 6px 14px; text-decoration: none; border-radius: 4px; display: inline-block;">
            + Create New Marketplace Listing Based on this Cycle &rarr;
        </a>
    </p>

    <?php if ($cycleListings->isEmpty()): ?>
        <p>No active marketplace listings created from this cycle yet. Record your harvest above and click "Create New Marketplace Listing".</p>
    <?php else: ?>
        <table border="1" cellpadding="6" cellspacing="0" style="width: 100%; max-width: 900px;">
            <thead style="background-color: #edf2f7;">
                <tr>
                    <th>Listing ID</th>
                    <th>Grade / Stock Lot</th>
                    <th>Listing Volume (kg)</th>
                    <th>Asking Price / kg</th>
                    <th>Total Asking Value</th>
                    <th>Status</th>
                    <th>Private Bids</th>
                    <th>Action</th>
                </tr>
            </thead>
            <tbody>
                <?php foreach ($cycleListings as $lst): ?>
                    <tr>
                        <td><strong>#<?= $lst->id; ?></strong></td>
                        <td>
                            Lot #<?= $lst->stock_id; ?>: 
                            <strong><?= htmlspecialchars($lst->stock->quality_grade ?? 'Standard', ENT_QUOTES, 'UTF-8'); ?></strong>
                        </td>
                        <td><?= number_format((float)$lst->quantity_kg, 2); ?> kg</td>
                        <td>PHP <?= number_format((float)$lst->asking_price_per_kg, 2); ?></td>
                        <td><strong>PHP <?= number_format((float)$lst->quantity_kg * (float)$lst->asking_price_per_kg, 2); ?></strong></td>
                        <td><?= strtoupper(htmlspecialchars($lst->status ?? 'AVAILABLE', ENT_QUOTES, 'UTF-8')); ?></td>
                        <td><strong><?= $lst->offers->count(); ?> bid(s)</strong></td>
                        <td>
                            <a href="review_bids.php?listing_id=<?= $lst->id; ?>">Review Bids</a> | 
                            <a href="my_listings.php">Manage Listings</a>
                        </td>
                    </tr>
                <?php endforeach; ?>
            </tbody>
        </table>
    <?php endif; ?>

    <hr>
    <p><small>&copy; <?= date('Y'); ?> CropDirect Mango Producer Hub</small></p>
</body>
</html>
