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
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>CropDirect - Mango Tree Cycle #<?= $cycle->id; ?> Management</title>
    <style>
        .page-navigation-bar {
            display: flex;
            gap: 10px;
            align-items: center;
            flex-wrap: wrap;
            margin-bottom: 24px;
        }
        .header-card {
            background-color: #CFEFE9;
            border-radius: 12px;
            padding: 24px;
            margin-bottom: 24px;
            border: 1px solid rgba(27, 153, 139, 0.2);
            box-shadow: 0 4px 12px rgba(11, 60, 73, 0.05);
        }
        .header-title-row {
            display: flex;
            justify-content: space-between;
            align-items: center;
            flex-wrap: wrap;
            gap: 12px;
            margin-bottom: 12px;
        }
        .header-title-row h2 {
            color: #0B3C49;
            font-size: 1.6rem;
            margin: 0;
        }
        .header-meta-list {
            display: flex;
            gap: 16px;
            align-items: center;
            flex-wrap: wrap;
            font-size: 0.95rem;
            color: #1E2A2E;
        }
        .stats-grid {
            display: grid;
            grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
            gap: 16px;
            margin-bottom: 24px;
        }
        .stat-card {
            background-color: #FFFFFF;
            border-radius: 10px;
            padding: 16px 18px;
            border-left: 4px solid #1B998B;
            box-shadow: 0 2px 8px rgba(11, 60, 73, 0.05);
        }
        .stat-card.warning { border-left-color: #FFB627; }
        .stat-card.accent { border-left-color: #FF7A3D; }
        .stat-card.dark { border-left-color: #0B3C49; }
        .stat-card.success { border-left-color: #1B998B; }

        .stat-label {
            font-size: 0.75rem;
            text-transform: uppercase;
            letter-spacing: 0.5px;
            color: rgba(30, 42, 46, 0.7);
            font-weight: 700;
        }
        .stat-value {
            font-size: 1.35rem;
            font-weight: 800;
            color: #0B3C49;
            margin: 4px 0 2px 0;
        }
        .form-grid {
            display: grid;
            grid-template-columns: repeat(auto-fit, minmax(240px, 1fr));
            gap: 14px;
        }
        .form-group {
            margin-bottom: 14px;
        }
        .form-group label {
            display: block;
            font-weight: 600;
            color: #0B3C49;
            margin-bottom: 6px;
            font-size: 0.9rem;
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
        .sub-card-form {
            background-color: rgba(207, 239, 233, 0.4);
            border: 1px solid rgba(27, 153, 139, 0.25);
            border-radius: 8px;
            padding: 18px;
            margin-top: 18px;
        }
        .checkbox-label {
            display: flex;
            align-items: center;
            gap: 10px;
            cursor: pointer;
            font-size: 0.9rem;
            color: #0B3C49;
        }
        .checkbox-label input[type="checkbox"] {
            width: 18px;
            height: 18px;
            accent-color: #1B998B;
            cursor: pointer;
        }
        .details-toggle {
            background-color: #FFFFFF;
            border: 1px solid rgba(11, 60, 73, 0.15);
            border-radius: 8px;
            padding: 12px 16px;
            margin-top: 14px;
        }
        .details-toggle summary {
            cursor: pointer;
            font-weight: 700;
            color: #0B3C49;
        }
    </style>
</head>
<body>
    <?php render_nav('../'); ?>

    <div class="dashboard-header">
        <h1>Mango Tree Production Cycle #<?= $cycle->id; ?></h1>
        <p class="subtitle">Complete cycle management: orchard block analytics, expenses, harvest breakdown, and live pricing calculators.</p>
    </div>

    <!-- Navigation Bar -->
    <div class="page-navigation-bar">
        <a href="index.php" class="btn-sm secondary">&larr; Back to Seller Dashboard</a>
        <a href="cycles.php" class="btn-sm">&larr; View All Farming Cycles</a>
        <a href="add_cycle.php" class="btn-primary-sm">+ Add New Cycle</a>
        <a href="log_puhunan.php?cycle_id=<?= $cycle->id; ?>" class="btn-sm">+ Log Expenses</a>
        <a href="harvest_breakdown.php?cycle_id=<?= $cycle->id; ?>" class="btn-sm">+ Harvest Breakdown</a>
    </div>

    <!-- Cycle Header & Snapshot -->
    <div class="header-card">
        <div class="header-title-row">
            <h2>🥭 <?= htmlspecialchars($cycle->crop->crop_name ?? 'Mango Tree', ENT_QUOTES, 'UTF-8'); ?> Orchard Block</h2>
            <form method="POST" action="cycle_details.php?id=<?= $cycle->id; ?>" style="display:flex; align-items:center; gap:8px;">
                <input type="hidden" name="action" value="update_status">
                <label for="status" style="font-weight:600; color:#0B3C49; font-size:0.85rem;">Status:</label>
                <select id="status" name="status" class="form-control" style="width:auto; padding:6px 12px; font-weight:700;" onchange="this.form.submit()">
                    <option value="active" <?= $cycle->status === 'active' ? 'selected' : ''; ?>>Active (Flowering / Fruit Care)</option>
                    <option value="planned" <?= $cycle->status === 'planned' ? 'selected' : ''; ?>>Planned (Pre-flower)</option>
                    <option value="harvested" <?= $cycle->status === 'harvested' ? 'selected' : ''; ?>>Harvested (Ready for Sale)</option>
                    <option value="completed" <?= $cycle->status === 'completed' ? 'selected' : ''; ?>>Completed (Fully Sold)</option>
                    <option value="cancelled" <?= $cycle->status === 'cancelled' ? 'selected' : ''; ?>>Cancelled</option>
                </select>
            </form>
        </div>

        <div class="header-meta-list">
            <div>
                Trees in Grove: <span class="badge" style="background-color:#1B998B;"><?= $treeCount > 0 ? number_format($treeCount) . ' Mango Trees' : 'Not specified'; ?></span>
            </div>
            <div>
                Timeline: <strong><?= htmlspecialchars((string)$cycle->date_from, ENT_QUOTES, 'UTF-8'); ?> &rarr; <?= htmlspecialchars((string)$cycle->date_to, ENT_QUOTES, 'UTF-8'); ?></strong>
                (<?= $cycle->duration_days ? $cycle->duration_days . ' days' : 'N/A'; ?>)
            </div>
            <?php if ($daysRemaining !== null): ?>
                <div>
                    Countdown:
                    <?php if ($daysRemaining > 0): ?>
                        <span class="badge" style="background-color:#0B3C49;"><?= $daysRemaining; ?> days until harvest</span>
                    <?php elseif ($daysRemaining === 0): ?>
                        <span class="badge" style="background-color:#FF7A3D;">Harvest date is TODAY</span>
                    <?php else: ?>
                        <span class="badge" style="background-color:rgba(30,42,46,0.6);"><?= abs($daysRemaining); ?> days past harvest date</span>
                    <?php endif; ?>
                </div>
            <?php endif; ?>
        </div>
    </div>

    <!-- Cycle Key Metrics Grid -->
    <div class="stats-grid">
        <div class="stat-card">
            <div class="stat-label">Mango Trees</div>
            <div class="stat-value"><?= $treeCount > 0 ? number_format($treeCount) : '-'; ?></div>
        </div>
        <div class="stat-card warning">
            <div class="stat-label">Expected Yield</div>
            <div class="stat-value"><?= $expectedYieldKg > 0 ? number_format($expectedYieldKg, 2) . ' kg' : 'Not set'; ?></div>
        </div>
        <div class="stat-card success">
            <div class="stat-label">Total Harvested</div>
            <div class="stat-value"><?= number_format($totalHarvestedKg, 2); ?> kg</div>
        </div>
        <div class="stat-card dark">
            <div class="stat-label">Logged Expenses</div>
            <div class="stat-value">PHP <?= number_format($totalLoggedExpenses, 2); ?></div>
        </div>
        <div class="stat-card accent">
            <div class="stat-label">Cost / kg (Breakeven)</div>
            <div class="stat-value"><?= $costOfProductionPerKg > 0 ? 'PHP ' . number_format($costOfProductionPerKg, 2) : 'N/A'; ?></div>
        </div>
        <div class="stat-card success">
            <div class="stat-label">Target Asking Price</div>
            <div class="stat-value"><?= $recommendedSellingPricePerKg > 0 ? 'PHP ' . number_format($recommendedSellingPricePerKg, 2) : '-'; ?></div>
        </div>
    </div>

    <!-- SECTION 1: EXPENSES FOR DIFFERENT THINGS -->
    <div class="card">
        <h3>1. Expenses for Different Things (Accumulated Puhunan)</h3>
        <p style="color: rgba(30, 42, 46, 0.8); font-size: 0.925rem; margin-bottom: 16px;">
            Production expenses for your mango orchard are tracked separately as they occur across the season. Total logged so far: <strong style="color:#0B3C49;">PHP <?= number_format($totalLoggedExpenses, 2); ?></strong>.
        </p>

        <?php if ($expensesByCategory->isNotEmpty()): ?>
            <h4 style="color:#0B3C49; margin-bottom:10px; font-size:0.95rem;">Expense Breakdown by Production Category:</h4>
            <div class="table-responsive">
                <table class="data-table" style="margin-bottom: 16px;">
                    <thead>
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
                                <td><strong style="color:#0B3C49;">PHP <?= number_format((float)$catTotal, 2); ?></strong></td>
                                <td><?= $totalLoggedExpenses > 0 ? round(((float)$catTotal / $totalLoggedExpenses) * 100, 1) : 0; ?>%</td>
                            </tr>
                        <?php endforeach; ?>
                    </tbody>
                </table>
            </div>
        <?php endif; ?>

        <!-- Fast Log Expense Form Sub-Card -->
        <div class="sub-card-form">
            <h4 style="color:#0B3C49; margin-bottom:12px;">+ Log an Expense for this Cycle</h4>
            <form method="POST" action="cycle_details.php?id=<?= $cycle->id; ?>">
                <input type="hidden" name="action" value="log_quick_expense">

                <div class="form-grid">
                    <div class="form-group">
                        <label for="category">Cost Item:*</label>
                        <select id="category" name="category" class="form-control" required>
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
                    </div>

                    <div class="form-group">
                        <label for="amount">Amount (PHP):*</label>
                        <input type="number" id="amount" name="amount" class="form-control" step="0.01" min="1" placeholder="e.g. 5000.00" required>
                    </div>

                    <div class="form-group">
                        <label for="worker_id">Assignee / Farm Worker (Optional):</label>
                        <select id="worker_id" name="worker_id" class="form-control">
                            <option value="">-- No Worker Assigned / Direct Purchase --</option>
                            <?php foreach ($workers as $w): ?>
                                <option value="<?= $w->id; ?>"><?= htmlspecialchars($w->name, ENT_QUOTES, 'UTF-8'); ?></option>
                            <?php endforeach; ?>
                        </select>
                    </div>

                    <div class="form-group">
                        <label for="expense_date">Date of Expense:*</label>
                        <input type="date" id="expense_date" name="expense_date" class="form-control" value="<?= date('Y-m-d'); ?>" required>
                    </div>
                </div>

                <div style="margin-top: 12px; display:flex; gap:12px; align-items:center;">
                    <button type="submit" class="btn-primary-sm">+ Record Expense Entry</button>
                    <a href="log_puhunan.php?cycle_id=<?= $cycle->id; ?>" class="btn-text">Open Full Expense Log Page &rarr;</a>
                </div>
            </form>
        </div>

        <?php if ($expenses->isNotEmpty()): ?>
            <details class="details-toggle">
                <summary>View All <?= $expenses->count(); ?> Logged Expense Transactions &darr;</summary>
                <div class="table-responsive" style="margin-top: 12px;">
                    <table class="data-table">
                        <thead>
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
                                    <td><span class="badge" style="background-color:#0B3C49;"><?= htmlspecialchars($exp->category ?? 'General', ENT_QUOTES, 'UTF-8'); ?></span></td>
                                    <td><?= htmlspecialchars($exp->worker->name ?? 'None / Farm Overhead', ENT_QUOTES, 'UTF-8'); ?></td>
                                    <td><strong style="color:#0B3C49;">PHP <?= number_format((float)$exp->amount, 2); ?></strong></td>
                                </tr>
                            <?php endforeach; ?>
                        </tbody>
                    </table>
                </div>
            </details>
        <?php endif; ?>
    </div>

    <!-- SECTION 2: HARVEST PER GRADE IN THIS CYCLE -->
    <div class="card" id="harvest-section">
        <h3>2. Harvest Breakdown by Quality Grade for this Cycle</h3>
        <p style="color: rgba(30, 42, 46, 0.8); font-size: 0.925rem; margin-bottom: 16px;">
            Record and manage how many kilograms of mangoes were harvested per quality grade for this cycle.
        </p>

        <div class="table-responsive">
            <table class="data-table">
                <thead>
                    <tr>
                        <th>Mango Quality Grade</th>
                        <th>Total Harvested (kg)</th>
                        <th>Remaining in Stock (kg)</th>
                        <th>Marketplace Listing Action</th>
                    </tr>
                </thead>
                <tbody>
                    <tr>
                        <td><strong>Class A - Export / Premium Grade</strong><br><small style="color:rgba(30,42,46,0.7);">Large/Medium, blemish-free table fruit</small></td>
                        <td><?= isset($harvestByGrade['Class A']) ? number_format((float)$harvestByGrade['Class A']['harvested'], 2) . ' kg' : '0.00 kg'; ?></td>
                        <td><strong style="color:#0B3C49;"><?= isset($harvestByGrade['Class A']) ? number_format((float)$harvestByGrade['Class A']['remaining'], 2) . ' kg' : '0.00 kg'; ?></strong></td>
                        <td>
                            <?php if (isset($harvestByGrade['Class A']) && (float)$harvestByGrade['Class A']['remaining'] > 0): ?>
                                <a href="post_listing.php?stock_id=<?= $harvestByGrade['Class A']['stock_ids'][0]; ?>&cycle_id=<?= $cycle->id; ?>" class="btn-action">
                                    + Post Listing from Class A &rarr;
                                </a>
                            <?php else: ?>
                                <span style="color: rgba(30,42,46,0.5); font-style: italic;">None available to list</span>
                            <?php endif; ?>
                        </td>
                    </tr>
                    <tr>
                        <td><strong>Class B - Standard Commercial Grade</strong><br><small style="color:rgba(30,42,46,0.7);">Supermarket &amp; local wholesale grade</small></td>
                        <td><?= isset($harvestByGrade['Class B']) ? number_format((float)$harvestByGrade['Class B']['harvested'], 2) . ' kg' : '0.00 kg'; ?></td>
                        <td><strong style="color:#0B3C49;"><?= isset($harvestByGrade['Class B']) ? number_format((float)$harvestByGrade['Class B']['remaining'], 2) . ' kg' : '0.00 kg'; ?></strong></td>
                        <td>
                            <?php if (isset($harvestByGrade['Class B']) && (float)$harvestByGrade['Class B']['remaining'] > 0): ?>
                                <a href="post_listing.php?stock_id=<?= $harvestByGrade['Class B']['stock_ids'][0]; ?>&cycle_id=<?= $cycle->id; ?>" class="btn-action">
                                    + Post Listing from Class B &rarr;
                                </a>
                            <?php else: ?>
                                <span style="color: rgba(30,42,46,0.5); font-style: italic;">None available to list</span>
                            <?php endif; ?>
                        </td>
                    </tr>
                    <tr>
                        <td><strong>Class C - Processing / Industrial Grade</strong><br><small style="color:rgba(30,42,46,0.7);">For dried mango, purée, juice, candies</small></td>
                        <td><?= isset($harvestByGrade['Class C']) ? number_format((float)$harvestByGrade['Class C']['harvested'], 2) . ' kg' : '0.00 kg'; ?></td>
                        <td><strong style="color:#0B3C49;"><?= isset($harvestByGrade['Class C']) ? number_format((float)$harvestByGrade['Class C']['remaining'], 2) . ' kg' : '0.00 kg'; ?></strong></td>
                        <td>
                            <?php if (isset($harvestByGrade['Class C']) && (float)$harvestByGrade['Class C']['remaining'] > 0): ?>
                                <a href="post_listing.php?stock_id=<?= $harvestByGrade['Class C']['stock_ids'][0]; ?>&cycle_id=<?= $cycle->id; ?>" class="btn-action">
                                    + Post Listing from Class C &rarr;
                                </a>
                            <?php else: ?>
                                <span style="color: rgba(30,42,46,0.5); font-style: italic;">None available to list</span>
                            <?php endif; ?>
                        </td>
                    </tr>
                    <?php foreach ($harvestByGrade as $gName => $gData): ?>
                        <?php if (!in_array($gName, ['Class A', 'Class B', 'Class C'], true)): ?>
                            <tr>
                                <td><strong><?= htmlspecialchars($gName, ENT_QUOTES, 'UTF-8'); ?></strong></td>
                                <td><?= number_format((float)$gData['harvested'], 2); ?> kg</td>
                                <td><strong style="color:#0B3C49;"><?= number_format((float)$gData['remaining'], 2); ?> kg</strong></td>
                                <td>
                                    <?php if ((float)$gData['remaining'] > 0): ?>
                                        <a href="post_listing.php?stock_id=<?= $gData['stock_ids'][0]; ?>&cycle_id=<?= $cycle->id; ?>" class="btn-action">
                                            + Post Listing &rarr;
                                        </a>
                                    <?php endif; ?>
                                </td>
                            </tr>
                        <?php endif; ?>
                    <?php endforeach; ?>
                </tbody>
            </table>
        </div>

        <!-- Add Harvest Intake Form Sub-Card -->
        <div class="sub-card-form">
            <h4 style="color:#0B3C49; margin-bottom:12px;">+ Add Harvested Kilograms per Grade for this Cycle</h4>
            <form method="POST" action="cycle_details.php?id=<?= $cycle->id; ?>">
                <input type="hidden" name="action" value="add_harvest_grade">

                <div class="form-grid">
                    <div class="form-group">
                        <label for="quality_grade">Quality Lot Grade:*</label>
                        <select id="quality_grade" name="quality_grade" class="form-control" required>
                            <option value="Class A">Class A - Premium / Export Grade (Large/Medium, blemish-free)</option>
                            <option value="Class B">Class B - Standard Commercial / Supermarket Grade</option>
                            <option value="Class C">Class C - Processing / Industrial Grade (Dried mango, purée)</option>
                            <option value="Organic Certified">Organic Certified Grade</option>
                        </select>
                    </div>

                    <div class="form-group">
                        <label for="quantity_harvested_kg">Harvested Volume (Kilograms):*</label>
                        <input type="number" id="quantity_harvested_kg" name="quantity_harvested_kg" class="form-control" step="0.01" min="1" placeholder="e.g. 1500.00" required>
                    </div>
                </div>

                <div class="form-group" style="margin-top: 4px;">
                    <label class="checkbox-label">
                        <input type="checkbox" name="mark_cycle_harvested" value="1" <?= $cycle->status === 'harvested' ? 'checked' : ''; ?>>
                        <span>Update cycle status to <strong>"Harvested"</strong></span>
                    </label>
                </div>

                <div style="margin-top: 12px;">
                    <button type="submit" class="btn-primary-sm">+ Record Harvest Lot for this Grade &rarr;</button>
                </div>
            </form>
        </div>
    </div>

    <!-- SECTION 3: DESIRED PROFIT & PRICING CALCULATOR -->
    <div class="card">
        <h3>3. Desired Profit &amp; Pricing Calculator (Near Harvest / Listing Stage)</h3>
        <p style="color: rgba(30, 42, 46, 0.8); font-size: 0.925rem; margin-bottom: 16px;">
            Desired profit is set when the cycle is near its end or ready for listing. Now that production costs and harvest volumes are established, enter your target profit below to compute your recommended asking price.
        </p>

        <div class="table-responsive">
            <table class="data-table">
                <tr>
                    <td><strong>Total Production Expenses Incurred:</strong></td>
                    <td><strong>PHP <?= number_format($totalLoggedExpenses, 2); ?></strong></td>
                </tr>
                <tr>
                    <td><strong>Effective Volume Base (Actual or Expected):</strong></td>
                    <td><?= number_format($effectiveVolume, 2); ?> kg (<?= $totalHarvestedKg > 0 ? 'Actual Harvested' : 'Expected Yield'; ?>)</td>
                </tr>
                <tr>
                    <td><strong>Cost of Production per kg (Breakeven Price):</strong></td>
                    <td><strong style="color: #FF7A3D;"><?= $costOfProductionPerKg > 0 ? 'PHP ' . number_format($costOfProductionPerKg, 2) . ' / kg' : 'PHP 0.00 / kg'; ?></strong></td>
                </tr>
                <tr>
                    <td><strong>Current Desired Net Profit:</strong></td>
                    <td><strong style="color: #0B3C49;">PHP <?= number_format($desiredProfit, 2); ?></strong></td>
                </tr>
                <tr>
                    <td><strong>Recommended Target Asking Price:</strong></td>
                    <td><strong style="color: #1B998B; font-size: 1.1rem;"><?= $recommendedSellingPricePerKg > 0 ? 'PHP ' . number_format($recommendedSellingPricePerKg, 2) . ' / kg' : 'Enter desired profit below'; ?></strong></td>
                </tr>
                <tr>
                    <td><strong>Projected Return on Investment (ROI):</strong></td>
                    <td><span class="badge" style="background-color:#1B998B; font-size:0.85rem;"><?= number_format((float)$projectedRoi, 2); ?>%</span></td>
                </tr>
            </table>
        </div>

        <div class="sub-card-form" style="margin-top: 18px;">
            <h4 style="color:#0B3C49; margin-bottom:12px;">Set or Update Desired Net Profit Target</h4>
            <form method="POST" action="cycle_details.php?id=<?= $cycle->id; ?>">
                <input type="hidden" name="action" value="set_desired_profit">
                <div class="form-group">
                    <label for="desired_profit">Desired Net Profit Target (PHP):*</label>
                    <input type="number" id="desired_profit" name="desired_profit" class="form-control" step="0.01" min="0" placeholder="e.g. 50000.00" value="<?= $desiredProfit > 0 ? htmlspecialchars((string)$desiredProfit, ENT_QUOTES, 'UTF-8') : ''; ?>" required style="max-width:320px;">
                    <small style="color:rgba(30,42,46,0.7); display:block; margin-top:4px;">Formula: Recommended Price / kg = (Total Expenses + Desired Profit) / Volume.</small>
                </div>
                <button type="submit" class="btn-primary-sm" style="margin-top:6px;">Save Desired Profit Target</button>
            </form>
        </div>
    </div>

    <!-- SECTION 4: LISTINGS BASED ON THIS CYCLE -->
    <div class="card">
        <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:12px; margin-bottom:16px;">
            <h3 style="margin-bottom:0; border-bottom:none; padding-bottom:0;">4. Listings Based on this Cycle</h3>
            <a href="post_listing.php?cycle_id=<?= $cycle->id; ?>" class="btn-primary-sm">
                + Create New Marketplace Listing Based on this Cycle &rarr;
            </a>
        </div>

        <?php $cycleListings = $stocks->flatMap->listings; ?>

        <?php if ($cycleListings->isEmpty()): ?>
            <p style="color: rgba(30, 42, 46, 0.7); text-align: center; padding: 20px 0;">No active marketplace listings created from this cycle yet. Record your harvest above and click "Create New Marketplace Listing".</p>
        <?php else: ?>
            <div class="table-responsive">
                <table class="data-table">
                    <thead>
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
                                    <span class="badge" style="background-color:#0B3C49;"><?= htmlspecialchars($lst->stock->quality_grade ?? 'Standard', ENT_QUOTES, 'UTF-8'); ?></span>
                                </td>
                                <td><?= number_format((float)$lst->quantity_kg, 2); ?> kg</td>
                                <td>PHP <?= number_format((float)$lst->asking_price_per_kg, 2); ?></td>
                                <td><strong style="color:#0B3C49;">PHP <?= number_format((float)$lst->quantity_kg * (float)$lst->asking_price_per_kg, 2); ?></strong></td>
                                <td><span class="badge" style="background-color:#1B998B;"><?= strtoupper(htmlspecialchars($lst->status ?? 'AVAILABLE', ENT_QUOTES, 'UTF-8')); ?></span></td>
                                <td><strong><?= $lst->offers->count(); ?> bid(s)</strong></td>
                                <td>
                                    <a href="review_bids.php?listing_id=<?= $lst->id; ?>" class="btn-action">Review Bids</a>
                                    <a href="my_listings.php" class="btn-text" style="margin-left:4px;">Manage</a>
                                </td>
                            </tr>
                        <?php endforeach; ?>
                    </tbody>
                </table>
            </div>
        <?php endif; ?>
    </div>

    <footer class="site-footer">
        <p><small>&copy; <?= date('Y'); ?> CropDirect Mango Producer Hub</small></p>
    </footer>
    </main></div>
</body>
</html>
