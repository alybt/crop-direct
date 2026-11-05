<?php
require_once __DIR__ . '/../init.php';

use App\Models\Crop;
use App\Models\Cycle;
use App\Models\Stock;

$user = require_role(['manager'], '../');

// Handle Quick Status Change
if (($_SERVER['REQUEST_METHOD'] ?? 'GET') === 'POST' && isset($_POST['action'])) {
    $cycleId = (int)($_POST['cycle_id'] ?? 0);
    $cycle = Cycle::where('id', $cycleId)->where('farmer_id', $user->id)->first();

    if ($cycle) {
        if ($_POST['action'] === 'update_status') {
            $newStatus = trim($_POST['new_status'] ?? '');
            $validStatuses = ['active', 'planned', 'harvested', 'completed', 'cancelled'];
            if (in_array($newStatus, $validStatuses, true)) {
                $cycle->status = $newStatus;
                $cycle->save();
                set_flash('success', "Cycle #{$cycle->id} status updated to " . strtoupper($newStatus) . ".");
            } else {
                set_flash('error', "Invalid cycle status specified.");
            }
        } elseif ($_POST['action'] === 'delete_cycle') {
            // Check if there are dependent records
            $hasStocks = $cycle->stocks()->count() > 0;
            $hasExpenses = $cycle->expenses()->count() > 0;
            if ($hasStocks) {
                set_flash('error', "Cannot delete Cycle #{$cycle->id} because harvested stock lots are already linked to it. You can mark it as 'cancelled' or 'completed' instead.");
            } else {
                $cycle->delete();
                set_flash('success', "Cycle #{$cycle->id} soft-deleted successfully.");
            }
        }
    } else {
        set_flash('error', "Cycle not found or unauthorized.");
    }
    $statusParam = isset($_GET['status']) ? '?status=' . urlencode($_GET['status']) : '';
    header("Location: cycles.php{$statusParam}");
    exit;
}

$statusFilter = trim($_GET['status'] ?? 'all');
$searchCrop = trim($_GET['search_crop'] ?? '');

$cyclesQuery = Cycle::where('farmer_id', $user->id)
    ->with(['crop', 'calculator', 'expenses', 'stocks'])
    ->orderBy('id', 'desc');

if (!empty($statusFilter) && $statusFilter !== 'all') {
    $cyclesQuery->where('status', $statusFilter);
}

if (!empty($searchCrop)) {
    $cyclesQuery->whereHas('crop', function ($q) use ($searchCrop) {
        $q->where('crop_name', 'like', "%{$searchCrop}%");
    });
}

$cycles = $cyclesQuery->get();

// All cycles for aggregates
$allUserCycles = Cycle::where('farmer_id', $user->id)
    ->with(['expenses', 'stocks'])
    ->get();

$totalCyclesCount = $allUserCycles->count();
$activeCyclesCount = $allUserCycles->where('status', 'active')->count();
$harvestedCyclesCount = $allUserCycles->where('status', 'harvested')->count();
$completedCyclesCount = $allUserCycles->where('status', 'completed')->count();
$plannedCyclesCount = $allUserCycles->where('status', 'planned')->count();

$totalPuhunanAll = $allUserCycles->sum('total_puhunan');
$totalLoggedExpensesAll = $allUserCycles->flatMap->expenses->sum('amount');
$totalHarvestedKgAll = $allUserCycles->flatMap->stocks->sum('quantity_harvested_kg');
?>
<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <title>CropDirect - Manage Farming Cycles</title>
</head>
<body>
    <h1>Manage Farming Cycles & Production</h1>
    <?php render_nav('../'); ?>

    <p>
        <a href="index.php">&larr; Back to Seller Dashboard</a> | 
        <a href="add_cycle.php" style="font-weight: bold; font-size: 1.05em;">+ Start New Farming Cycle</a> | 
        <a href="log_puhunan.php">Log Costs (Puhunan)</a> | 
        <a href="harvest_breakdown.php">Harvest Breakdown</a> | 
        <a href="inventory.php">Inventory Stockpile</a>
    </p>

    <h2>Farming Cycles Overview</h2>
    <table border="1" cellpadding="6" cellspacing="0">
        <thead>
            <tr>
                <th>Total Cycles</th>
                <th>Active</th>
                <th>Planned</th>
                <th>Harvested</th>
                <th>Completed</th>
                <th>Total Planned Capital</th>
                <th>Total Logged Expenses</th>
                <th>Total Harvest Volume</th>
            </tr>
        </thead>
        <tbody>
            <tr>
                <td><strong><?= $totalCyclesCount; ?></strong></td>
                <td><strong><?= $activeCyclesCount; ?></strong></td>
                <td><?= $plannedCyclesCount; ?></td>
                <td><?= $harvestedCyclesCount; ?></td>
                <td><?= $completedCyclesCount; ?></td>
                <td>PHP <?= number_format((float)$totalPuhunanAll, 2); ?></td>
                <td>PHP <?= number_format((float)$totalLoggedExpensesAll, 2); ?></td>
                <td><strong><?= number_format((float)$totalHarvestedKgAll, 2); ?> kg</strong></td>
            </tr>
        </tbody>
    </table>

    <br>

    <fieldset>
        <legend><strong>Filter Cycles</strong></legend>
        <form method="GET" action="cycles.php">
            <p>
                <strong>Filter by Status:</strong> &nbsp;
                <a href="cycles.php?status=all" <?= ($statusFilter === 'all') ? 'style="font-weight: bold; text-decoration: underline;"' : ''; ?>>All (<?= $totalCyclesCount; ?>)</a> | 
                <a href="cycles.php?status=active" <?= ($statusFilter === 'active') ? 'style="font-weight: bold; text-decoration: underline;"' : ''; ?>>Active (<?= $activeCyclesCount; ?>)</a> | 
                <a href="cycles.php?status=planned" <?= ($statusFilter === 'planned') ? 'style="font-weight: bold; text-decoration: underline;"' : ''; ?>>Planned (<?= $plannedCyclesCount; ?>)</a> | 
                <a href="cycles.php?status=harvested" <?= ($statusFilter === 'harvested') ? 'style="font-weight: bold; text-decoration: underline;"' : ''; ?>>Harvested (<?= $harvestedCyclesCount; ?>)</a> | 
                <a href="cycles.php?status=completed" <?= ($statusFilter === 'completed') ? 'style="font-weight: bold; text-decoration: underline;"' : ''; ?>>Completed (<?= $completedCyclesCount; ?>)</a> | 
                <a href="cycles.php?status=cancelled" <?= ($statusFilter === 'cancelled') ? 'style="font-weight: bold; text-decoration: underline;"' : ''; ?>>Cancelled</a>
            </p>
            <p>
                <label for="search_crop">Search by Crop Name:</label>
                <input type="text" id="search_crop" name="search_crop" placeholder="e.g. Onion, Tomato" value="<?= htmlspecialchars($searchCrop, ENT_QUOTES, 'UTF-8'); ?>">
                <input type="hidden" name="status" value="<?= htmlspecialchars($statusFilter, ENT_QUOTES, 'UTF-8'); ?>">
                <button type="submit">Filter</button>
                <?php if (!empty($searchCrop) || $statusFilter !== 'all'): ?>
                    <a href="cycles.php">Reset Filters</a>
                <?php endif; ?>
            </p>
        </form>
    </fieldset>

    <br>

    <h2>Your Farming Cycles (<?= $cycles->count(); ?> found)</h2>

    <?php if ($cycles->isEmpty()): ?>
        <p>No farming cycles found matching your criteria.</p>
        <p><a href="add_cycle.php"><strong>+ Click here to add your first farming cycle</strong></a></p>
    <?php else: ?>
        <table border="1" cellpadding="6" cellspacing="0" style="width: 100%;">
            <thead>
                <tr>
                    <th>Cycle ID</th>
                    <th>Crop</th>
                    <th>Status</th>
                    <th>Timeline &amp; Duration</th>
                    <th>Capital &amp; Costs</th>
                    <th>Yield (Projected vs Harvested)</th>
                    <th>Profit Targets &amp; ROI</th>
                    <th>Cycle Operations</th>
                </tr>
            </thead>
            <tbody>
                <?php foreach ($cycles as $c): ?>
                    <?php
                        $calc = $c->calculator;
                        $loggedExp = $c->expenses->sum('amount');
                        $harvestedKg = $c->stocks->sum('quantity_harvested_kg');
                        $expectedYieldKg = $calc->expected_yield_kg ?? null;

                        $budgetRemaining = (float)$c->total_puhunan - (float)$loggedExp;
                        $yieldPct = ($expectedYieldKg && $expectedYieldKg > 0) ? round(($harvestedKg / $expectedYieldKg) * 100, 1) : null;

                        $statusUpper = strtoupper($c->status ?? 'ACTIVE');
                    ?>
                    <tr>
                        <td>
                            <strong>#<?= $c->id; ?></strong>
                        </td>
                        <td>
                            <a href="cycle_details.php?id=<?= $c->id; ?>">
                                <strong><?= htmlspecialchars($c->crop->crop_name ?? 'Mango Tree', ENT_QUOTES, 'UTF-8'); ?></strong>
                            </a>
                            <br>
                            <small>🌳 <strong><?= $c->tree_count ? number_format($c->tree_count) . ' trees' : 'Tree count not set'; ?></strong></small>
                        </td>
                        <td>
                            <strong><?= $statusUpper; ?></strong>
                            <br>
                            <form method="POST" action="cycles.php<?= $statusFilter !== 'all' ? '?status=' . urlencode($statusFilter) : ''; ?>" style="margin-top: 4px;">
                                <input type="hidden" name="action" value="update_status">
                                <input type="hidden" name="cycle_id" value="<?= $c->id; ?>">
                                <select name="new_status" onchange="this.form.submit()" style="font-size: 0.85em;">
                                    <option value="">Change Status...</option>
                                    <option value="active" <?= $c->status === 'active' ? 'disabled' : ''; ?>>Set Active</option>
                                    <option value="harvested" <?= $c->status === 'harvested' ? 'disabled' : ''; ?>>Set Harvested</option>
                                    <option value="completed" <?= $c->status === 'completed' ? 'disabled' : ''; ?>>Set Completed</option>
                                    <option value="cancelled" <?= $c->status === 'cancelled' ? 'disabled' : ''; ?>>Set Cancelled</option>
                                </select>
                            </form>
                        </td>
                        <td>
                            <?= htmlspecialchars((string)$c->date_from, ENT_QUOTES, 'UTF-8'); ?> &rarr; <?= htmlspecialchars((string)$c->date_to, ENT_QUOTES, 'UTF-8'); ?>
                            <br>
                            <small>
                                Duration: <strong><?= $c->duration_days ? $c->duration_days . ' days' : 'N/A'; ?></strong>
                            </small>
                        </td>
                        <td>
                            Logged Expenses: <strong>PHP <?= number_format((float)$loggedExp, 2); ?></strong><br>
                            <small><a href="log_puhunan.php?cycle_id=<?= $c->id; ?>">+ Record Expenses</a></small>
                        </td>
                        <td>
                            Expected Yield: <?= $expectedYieldKg ? number_format((float)$expectedYieldKg, 2) . ' kg' : 'Not set'; ?><br>
                            Harvested: <strong><?= number_format((float)$harvestedKg, 2); ?> kg</strong><br>
                            <?php if ($yieldPct !== null): ?>
                                <small>Attainment: <strong><?= $yieldPct; ?>%</strong></small>
                            <?php endif; ?>
                        </td>
                        <td>
                            <?php if ((float)$c->target_profit > 0): ?>
                                Target Profit: <strong>PHP <?= number_format((float)$c->target_profit, 2); ?></strong><br>
                                Projected ROI: <strong><?= $calc && $calc->projected_roi_percentage !== null ? number_format((float)$calc->projected_roi_percentage, 2) . '%' : 'N/A'; ?></strong><br>
                                <small>
                                    Target Price: <?= ($calc && $calc->target_selling_price_per_kg) ? 'PHP ' . number_format((float)$calc->target_selling_price_per_kg, 2) . '/kg' : 'N/A'; ?>
                                </small>
                            <?php else: ?>
                                <span style="color: #718096; font-style: italic;">Profit target set near end of cycle / listing</span>
                            <?php endif; ?>
                        </td>
                        <td>
                            <p style="margin: 2px 0;">
                                <a href="cycle_details.php?id=<?= $c->id; ?>"><strong>View Details &amp; Harvest &rarr;</strong></a>
                            </p>
                            <p style="margin: 2px 0;">
                                <a href="log_puhunan.php?cycle_id=<?= $c->id; ?>">+ Log Expenses</a>
                            </p>
                            <p style="margin: 2px 0;">
                                <a href="harvest_breakdown.php?cycle_id=<?= $c->id; ?>">+ Harvest by Grade</a>
                            </p>
                            <?php if ($c->stocks->count() === 0): ?>
                                <form method="POST" action="cycles.php<?= $statusFilter !== 'all' ? '?status=' . urlencode($statusFilter) : ''; ?>" onsubmit="return confirm('Are you sure you want to delete Cycle #<?= $c->id; ?>?');" style="margin-top: 6px;">
                                    <input type="hidden" name="action" value="delete_cycle">
                                    <input type="hidden" name="cycle_id" value="<?= $c->id; ?>">
                                    <button type="submit" style="font-size: 0.8em; color: darkred;">Delete Cycle</button>
                                </form>
                            <?php endif; ?>
                        </td>
                    </tr>
                <?php endforeach; ?>
            </tbody>
        </table>
    <?php endif; ?>

    <hr>
    <p><small>&copy; <?= date('Y'); ?> CropDirect Producer Hub</small></p>
</body>
</html>
