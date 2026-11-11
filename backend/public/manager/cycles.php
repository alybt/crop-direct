<?php
require_once __DIR__ . '/../init.php';

use App\Models\Crop;
use App\Models\Cycle;
use App\Models\Stock;

$user = require_role(['manager'], '../');

// Handle Quick Status Change & Delete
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
            if ($hasStocks) {
                set_flash('error', "Cannot delete Cycle #{$cycle->id} because harvested stock lots are already linked to it. You can mark it as 'cancelled' or 'completed' instead.");
            } else {
                $cycle->delete();
                set_flash('success', "Cycle #{$cycle->id} deleted successfully.");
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
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>CropDirect - Manage Farming Cycles</title>
    <style>
        .page-navigation-bar {
            display: flex;
            gap: 10px;
            align-items: center;
            flex-wrap: wrap;
            margin-bottom: 24px;
        }
        .stats-grid {
            display: grid;
            grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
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
        .stat-card.danger { border-left-color: #F25C78; }
        .stat-label {
            font-size: 0.75rem;
            text-transform: uppercase;
            letter-spacing: 0.5px;
            color: rgba(30, 42, 46, 0.7);
            font-weight: 700;
        }
        .stat-value {
            font-size: 1.4rem;
            font-weight: 800;
            color: #0B3C49;
            margin: 4px 0 2px 0;
        }
        .stat-subtext {
            font-size: 0.8rem;
            color: rgba(30, 42, 46, 0.75);
        }

        /* Filter Section Styling */
        .filter-card {
            background-color: #CFEFE9;
            border-radius: 12px;
            padding: 20px;
            margin-bottom: 24px;
            border: 1px solid rgba(27, 153, 139, 0.2);
        }
        .filter-pills {
            display: flex;
            gap: 8px;
            flex-wrap: wrap;
            margin-bottom: 16px;
        }
        .filter-pill {
            background-color: #FFFFFF;
            color: #0B3C49;
            padding: 6px 14px;
            border-radius: 20px;
            text-decoration: none;
            font-size: 0.85rem;
            font-weight: 600;
            transition: all 0.2s;
            border: 1px solid rgba(11, 60, 73, 0.15);
        }
        .filter-pill:hover, .filter-pill.active {
            background-color: #0B3C49;
            color: #FFFFFF;
            border-color: #0B3C49;
        }
        .search-form-row {
            display: flex;
            gap: 12px;
            align-items: center;
            flex-wrap: wrap;
        }
        .search-input {
            padding: 8px 14px;
            border: 1px solid rgba(11, 60, 73, 0.25);
            border-radius: 6px;
            font-size: 0.9rem;
            min-width: 240px;
            flex-grow: 1;
            max-width: 380px;
        }

        /* Status Badge Variants */
        .badge-status-active { background-color: #1B998B; color: #FFFFFF; }
        .badge-status-planned { background-color: #FFB627; color: #1E2A2E; }
        .badge-status-harvested { background-color: #0B3C49; color: #FFFFFF; }
        .badge-status-completed { background-color: #1B998B; color: #FFFFFF; }
        .badge-status-cancelled { background-color: #F25C78; color: #FFFFFF; }

        .select-status {
            padding: 4px 8px;
            font-size: 0.8rem;
            border-radius: 4px;
            border: 1px solid rgba(11, 60, 73, 0.3);
            background-color: #FFFFFF;
            color: #0B3C49;
            cursor: pointer;
            margin-top: 4px;
        }
        .action-button-stack {
            display: flex;
            flex-direction: column;
            gap: 6px;
        }
        .btn-delete {
            background-color: rgba(242, 92, 120, 0.15);
            color: #F25C78;
            border: 1px solid #F25C78;
            padding: 4px 10px;
            border-radius: 4px;
            font-size: 0.75rem;
            font-weight: 700;
            cursor: pointer;
            transition: all 0.2s;
        }
        .btn-delete:hover {
            background-color: #F25C78;
            color: #FFFFFF;
        }
    </style>
</head>
<body>
    <?php render_nav('../'); ?>

    <div class="dashboard-header">
        <h1>Manage Farming Cycles &amp; Production</h1>
        <p class="subtitle">Monitor active crops, operational expenses, timeline schedules, and harvest totals.</p>
    </div>

    <!-- Quick Navigation Links -->
    <div class="page-navigation-bar">
        <a href="index.php" class="btn-sm secondary">&larr; Back to Seller Dashboard</a>
        <a href="add_cycle.php" class="btn-primary-sm">+ Start New Farming Cycle</a>
        <a href="log_puhunan.php" class="btn-sm">Log Costs (Puhunan)</a>
        <a href="harvest_breakdown.php" class="btn-sm">Harvest Breakdown</a>
        <a href="inventory.php" class="btn-sm">Inventory Stockpile</a>
    </div>

    <!-- Key Aggregates Cards -->
    <div class="stats-grid">
        <div class="stat-card">
            <div class="stat-label">Total Cycles</div>
            <div class="stat-value"><?= $totalCyclesCount; ?></div>
            <div class="stat-subtext"><?= $activeCyclesCount; ?> active / <?= $plannedCyclesCount; ?> planned</div>
        </div>
        <div class="stat-card warning">
            <div class="stat-label">Logged Expenses</div>
            <div class="stat-value">PHP <?= number_format((float)$totalLoggedExpensesAll, 2); ?></div>
            <div class="stat-subtext">Planned Cap: PHP <?= number_format((float)$totalPuhunanAll, 2); ?></div>
        </div>
        <div class="stat-card accent">
            <div class="stat-label">Total Harvest Volume</div>
            <div class="stat-value"><?= number_format((float)$totalHarvestedKgAll, 2); ?> kg</div>
            <div class="stat-subtext"><?= $harvestedCyclesCount; ?> harvested / <?= $completedCyclesCount; ?> completed</div>
        </div>
    </div>

    <!-- Filter Section -->
    <div class="filter-card">
        <h4 style="color:#0B3C49; margin-bottom:12px; font-size:1rem;">Filter Farming Cycles</h4>
        <div class="filter-pills">
            <a href="cycles.php?status=all" class="filter-pill <?= ($statusFilter === 'all') ? 'active' : ''; ?>">All (<?= $totalCyclesCount; ?>)</a>
            <a href="cycles.php?status=active" class="filter-pill <?= ($statusFilter === 'active') ? 'active' : ''; ?>">Active (<?= $activeCyclesCount; ?>)</a>
            <a href="cycles.php?status=planned" class="filter-pill <?= ($statusFilter === 'planned') ? 'active' : ''; ?>">Planned (<?= $plannedCyclesCount; ?>)</a>
            <a href="cycles.php?status=harvested" class="filter-pill <?= ($statusFilter === 'harvested') ? 'active' : ''; ?>">Harvested (<?= $harvestedCyclesCount; ?>)</a>
            <a href="cycles.php?status=completed" class="filter-pill <?= ($statusFilter === 'completed') ? 'active' : ''; ?>">Completed (<?= $completedCyclesCount; ?>)</a>
            <a href="cycles.php?status=cancelled" class="filter-pill <?= ($statusFilter === 'cancelled') ? 'active' : ''; ?>">Cancelled</a>
        </div>

        <form method="GET" action="cycles.php">
            <div class="search-form-row">
                <input type="text" id="search_crop" name="search_crop" class="search-input" placeholder="Search by crop name (e.g. Mango Tree, Onion)" value="<?= htmlspecialchars($searchCrop, ENT_QUOTES, 'UTF-8'); ?>">
                <input type="hidden" name="status" value="<?= htmlspecialchars($statusFilter, ENT_QUOTES, 'UTF-8'); ?>">
                <button type="submit" class="btn-primary-sm">Filter Results</button>
                <?php if (!empty($searchCrop) || $statusFilter !== 'all'): ?>
                    <a href="cycles.php" class="btn-text">Reset Filters</a>
                <?php endif; ?>
            </div>
        </form>
    </div>

    <!-- Cycles Data Table Card -->
    <div class="card">
        <h3>Your Farming Cycles (<?= $cycles->count(); ?> found)</h3>

        <?php if ($cycles->isEmpty()): ?>
            <div style="text-align: center; padding: 30px 10px;">
                <p style="color: rgba(30, 42, 46, 0.7); font-size: 1rem; margin-bottom: 12px;">No farming cycles found matching your criteria.</p>
                <a href="add_cycle.php" class="btn-primary">+ Click here to add your first farming cycle</a>
            </div>
        <?php else: ?>
            <div class="table-responsive">
                <table class="data-table">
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

                                $yieldPct = ($expectedYieldKg && $expectedYieldKg > 0) ? round(($harvestedKg / $expectedYieldKg) * 100, 1) : null;
                                $statusLower = strtolower($c->status ?? 'active');
                                $statusUpper = strtoupper($statusLower);
                            ?>
                            <tr>
                                <td>
                                    <strong>#<?= $c->id; ?></strong>
                                </td>
                                <td>
                                    <a href="cycle_details.php?id=<?= $c->id; ?>" style="color: #0B3C49; text-decoration: underline;">
                                        <strong><?= htmlspecialchars($c->crop->crop_name ?? 'Mango Tree', ENT_QUOTES, 'UTF-8'); ?></strong>
                                    </a>
                                    <br>
                                    <small style="color: rgba(30, 42, 46, 0.75);">🌳 <strong><?= $c->tree_count ? number_format($c->tree_count) . ' trees' : 'Tree count not set'; ?></strong></small>
                                </td>
                                <td>
                                    <span class="badge badge-status-<?= $statusLower; ?>"><?= $statusUpper; ?></span>
                                    <br>
                                    <form method="POST" action="cycles.php<?= $statusFilter !== 'all' ? '?status=' . urlencode($statusFilter) : ''; ?>">
                                        <input type="hidden" name="action" value="update_status">
                                        <input type="hidden" name="cycle_id" value="<?= $c->id; ?>">
                                        <select name="new_status" class="select-status" onchange="this.form.submit()">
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
                                    <small style="color: rgba(30, 42, 46, 0.75);">
                                        Duration: <strong><?= $c->duration_days ? $c->duration_days . ' days' : 'N/A'; ?></strong>
                                    </small>
                                </td>
                                <td>
                                    Logged Expenses: <br><strong style="color:#0B3C49;">PHP <?= number_format((float)$loggedExp, 2); ?></strong><br>
                                    <small><a href="log_puhunan.php?cycle_id=<?= $c->id; ?>" class="btn-text" style="margin-left:0;">+ Record Expenses</a></small>
                                </td>
                                <td>
                                    Expected Yield: <?= $expectedYieldKg ? number_format((float)$expectedYieldKg, 2) . ' kg' : 'Not set'; ?><br>
                                    Harvested: <strong><?= number_format((float)$harvestedKg, 2); ?> kg</strong><br>
                                    <?php if ($yieldPct !== null): ?>
                                        <small style="color: #1B998B;">Attainment: <strong><?= $yieldPct; ?>%</strong></small>
                                    <?php endif; ?>
                                </td>
                                <td>
                                    <?php if ((float)$c->target_profit > 0): ?>
                                        Target Profit: <strong>PHP <?= number_format((float)$c->target_profit, 2); ?></strong><br>
                                        Projected ROI: <strong><?= $calc && $calc->projected_roi_percentage !== null ? number_format((float)$calc->projected_roi_percentage, 2) . '%' : 'N/A'; ?></strong><br>
                                        <small style="color: rgba(30, 42, 46, 0.75);">
                                            Target Price: <?= ($calc && $calc->target_selling_price_per_kg) ? 'PHP ' . number_format((float)$calc->target_selling_price_per_kg, 2) . '/kg' : 'N/A'; ?>
                                        </small>
                                    <?php else: ?>
                                        <span style="color: rgba(30, 42, 46, 0.6); font-style: italic; font-size: 0.85rem;">Profit target set near end of cycle / listing</span>
                                    <?php endif; ?>
                                </td>
                                <td>
                                    <div class="action-button-stack">
                                        <a href="cycle_details.php?id=<?= $c->id; ?>" class="btn-action">View Details &rarr;</a>
                                        <a href="log_puhunan.php?cycle_id=<?= $c->id; ?>" class="btn-action" style="background-color: #1B998B; color: #FFFFFF;">+ Log Expenses</a>
                                        <a href="harvest_breakdown.php?cycle_id=<?= $c->id; ?>" class="btn-action" style="background-color: #FF7A3D; color: #FFFFFF;">+ Harvest Grade</a>
                                        <?php if ($c->stocks->count() === 0): ?>
                                            <form method="POST" action="cycles.php<?= $statusFilter !== 'all' ? '?status=' . urlencode($statusFilter) : ''; ?>" onsubmit="return confirm('Are you sure you want to delete Cycle #<?= $c->id; ?>?');" style="margin-top: 4px;">
                                                <input type="hidden" name="action" value="delete_cycle">
                                                <input type="hidden" name="cycle_id" value="<?= $c->id; ?>">
                                                <button type="submit" class="btn-delete">Delete Cycle</button>
                                            </form>
                                        <?php endif; ?>
                                    </div>
                                </td>
                            </tr>
                        <?php endforeach; ?>
                    </tbody>
                </table>
            </div>
        <?php endif; ?>
    </div>

    <footer class="site-footer">
        <p><small>&copy; <?= date('Y'); ?> CropDirect Producer Hub</small></p>
    </footer>
    </main></div>
</body>
</html>
