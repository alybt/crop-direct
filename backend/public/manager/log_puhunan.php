<?php
require_once __DIR__ . '/../init.php';

use App\Models\Cycle;
use App\Models\Expense;
use App\Models\Worker;

$user = require_role(['manager'], '../');

// Handle Log Expense Submission
if (($_SERVER['REQUEST_METHOD'] ?? 'GET') === 'POST' && isset($_POST['action']) && $_POST['action'] === 'log_expense') {
    $cycleId = (int)($_POST['cycle_id'] ?? 0);
    $category = trim($_POST['category'] ?? '');
    $workerId = !empty($_POST['worker_id']) ? (int)$_POST['worker_id'] : null;
    $amount = (float)($_POST['amount'] ?? 0);
    $expenseDate = $_POST['expense_date'] ?: date('Y-m-d');

    // Verify ownership of the cycle
    $cycle = Cycle::where('id', $cycleId)->where('farmer_id', $user->id)->first();

    if (!$cycle) {
        set_flash('error', "Invalid cycle selected. You may only log costs for your own farm cycles.");
    } elseif ($amount <= 0 || empty($category)) {
        set_flash('error', "Please provide a valid expense category and positive amount.");
    } else {
        Expense::create([
            'cycle_id' => $cycle->id,
            'category' => $category,
            'worker_id' => $workerId,
            'amount' => $amount,
            'expense_date' => $expenseDate,
            'input_date' => now(),
        ]);

        // Keep total_puhunan updated
        $cycle->total_puhunan = (float)$cycle->total_puhunan + $amount;
        $cycle->save();

        set_flash('success', "Puhunan expense of PHP " . number_format($amount, 2) . " ({$category}) recorded for Cycle #{$cycle->id}.");
        header("Location: log_puhunan.php?cycle_id={$cycle->id}");
        exit;
    }
}

$cycleIdFilter = isset($_GET['cycle_id']) ? (int)$_GET['cycle_id'] : 0;

$cycles = Cycle::where('farmer_id', $user->id)->with('crop')->orderBy('id', 'desc')->get();
$workers = Worker::orderBy('name', 'asc')->get();

$expensesQuery = Expense::whereHas('cycle', function ($q) use ($user) {
        $q->where('farmer_id', $user->id);
    })
    ->with(['cycle.crop', 'worker'])
    ->orderBy('expense_date', 'desc');

if ($cycleIdFilter > 0) {
    $expensesQuery->where('cycle_id', $cycleIdFilter);
}

$expenses = $expensesQuery->get();
$totalExpensesLogged = $expenses->sum('amount');
?>
<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>CropDirect - Log Puhunan (Production Cost Log)</title>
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
            margin-bottom: 16px;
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
        .stats-summary-card {
            background-color: #FFFFFF;
            border-radius: 10px;
            padding: 18px 22px;
            border-left: 4px solid #FFB627;
            box-shadow: 0 2px 8px rgba(11, 60, 73, 0.05);
            margin-bottom: 24px;
            display: flex;
            justify-content: space-between;
            align-items: center;
            flex-wrap: wrap;
            gap: 12px;
        }
        .stats-summary-title {
            font-size: 0.8rem;
            text-transform: uppercase;
            letter-spacing: 0.5px;
            color: rgba(30, 42, 46, 0.7);
            font-weight: 700;
        }
        .stats-summary-value {
            font-size: 1.6rem;
            font-weight: 800;
            color: #0B3C49;
            margin-top: 4px;
        }
        .filter-bar {
            display: flex;
            align-items: center;
            gap: 10px;
            flex-wrap: wrap;
        }
    </style>
</head>
<body>
    <?php render_nav('../'); ?>

    <div class="dashboard-header">
        <h1>Log Puhunan (Production Cost Log)</h1>
        <p class="subtitle">Record and track every agricultural expense (labor, materials, inputs) per farming cycle.</p>
    </div>

    <!-- Page Quick Links -->
    <div class="page-navigation-bar">
        <a href="index.php" class="btn-sm secondary">&larr; Back to Seller Dashboard</a>
        <a href="cycles.php" class="btn-sm">View Farming Cycles</a>
        <a href="harvest_breakdown.php" class="btn-sm">Harvest Breakdown</a>
        <a href="inventory.php" class="btn-sm">Inventory Stockpile</a>
    </div>

    <!-- Expense Entry Form Card -->
    <div class="card">
        <h3>New Puhunan Cost Entry</h3>
        <form method="POST" action="log_puhunan.php">
            <input type="hidden" name="action" value="log_expense">

            <div class="form-grid">
                <div class="form-group" style="grid-column: 1 / -1;">
                    <label for="cycle_id">Farming Cycle:*</label>
                    <select id="cycle_id" name="cycle_id" class="form-control" required>
                        <option value="">-- Choose Farming Cycle --</option>
                        <?php foreach ($cycles as $c): ?>
                            <option value="<?= $c->id; ?>" <?= $cycleIdFilter === $c->id ? 'selected' : ''; ?>>
                                Cycle #<?= $c->id; ?>: <?= htmlspecialchars($c->crop->crop_name ?? 'Mango Tree', ENT_QUOTES, 'UTF-8'); ?>
                                (<?= $c->tree_count ? $c->tree_count . ' trees, ' : ''; ?><?= htmlspecialchars((string)$c->date_from, ENT_QUOTES, 'UTF-8'); ?> to <?= htmlspecialchars((string)$c->date_to, ENT_QUOTES, 'UTF-8'); ?>) - <?= strtoupper($c->status ?? 'ACTIVE'); ?>
                            </option>
                        <?php endforeach; ?>
                    </select>
                </div>

                <div class="form-group">
                    <label for="category">Cost Category:*</label>
                    <select id="category" name="category" class="form-control" required>
                        <option value="">-- Select Expense Category --</option>
                        <option value="Flower Inducer & Spraying">Flower Inducer &amp; Spraying (Potassium Nitrate / Paclobutrazol)</option>
                        <option value="Fruit Bagging Materials & Labor">Fruit Bagging Materials &amp; Labor (Pest protection)</option>
                        <option value="Fertilizer & Soil Nutrients">Fertilizer &amp; Foliar Nutrients (Organic / 14-14-14)</option>
                        <option value="Pest & Disease Control">Pest &amp; Anthracnose Control (Fruit fly / Cecid fly spray)</option>
                        <option value="Tree Pruning & Orchard Maintenance">Tree Pruning &amp; Orchard Sanitation Labor</option>
                        <option value="Irrigation & Fuel">Irrigation Water Pump &amp; Fuel</option>
                        <option value="Labor - Harvesting & Crates">Labor - Harvesting &amp; Crating / Bamboo Poles</option>
                        <option value="Farm Logistics & Transport">Farm Logistics &amp; Transport to Warehouse</option>
                        <option value="Miscellaneous & Farm Overhead">Miscellaneous &amp; General Farm Overhead</option>
                    </select>
                </div>

                <div class="form-group">
                    <label for="worker_id">Assigned Worker (Optional):</label>
                    <select id="worker_id" name="worker_id" class="form-control">
                        <option value="">-- None / General Farm Cost --</option>
                        <?php foreach ($workers as $w): ?>
                            <option value="<?= $w->id; ?>"><?= htmlspecialchars($w->name, ENT_QUOTES, 'UTF-8'); ?> (Rate: PHP <?= number_format((float)$w->salary, 2); ?>)</option>
                        <?php endforeach; ?>
                    </select>
                </div>

                <div class="form-group">
                    <label for="amount">Expense Amount (PHP):*</label>
                    <input type="number" id="amount" name="amount" class="form-control" step="0.01" min="1" placeholder="e.g. 7500.00" required>
                </div>

                <div class="form-group">
                    <label for="expense_date">Date of Expense:*</label>
                    <input type="date" id="expense_date" name="expense_date" class="form-control" value="<?= date('Y-m-d'); ?>" required>
                </div>
            </div>

            <div style="margin-top: 12px;">
                <button type="submit" class="btn-primary" style="padding: 10px 24px;">+ Log Cost Entry to Cycle</button>
            </div>
        </form>
    </div>

    <!-- Total Logged Summary Metric Card -->
    <div class="stats-summary-card">
        <div>
            <div class="stats-summary-title">Total Logged Costs in Selection</div>
            <div class="stats-summary-value">PHP <?= number_format((float)$totalExpensesLogged, 2); ?></div>
        </div>
        <div>
            <span class="badge" style="background:#1B998B; font-size:0.85rem; padding:6px 14px;"><?= $expenses->count(); ?> Expense Record(s)</span>
        </div>
    </div>

    <!-- Expenses Ledger Table Card -->
    <div class="card">
        <div style="display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 12px; margin-bottom: 16px;">
            <h3 style="margin-bottom:0; border-bottom:none; padding-bottom:0;">Recorded Expenses Ledger</h3>

            <form method="GET" action="log_puhunan.php" class="filter-bar">
                <label for="filter_cycle" style="font-weight: 600; font-size: 0.875rem; color: #0B3C49;">Filter by Cycle:</label>
                <select id="filter_cycle" name="cycle_id" class="form-control" style="width: auto; padding: 6px 12px;" onchange="this.form.submit();">
                    <option value="0">-- All Farming Cycles --</option>
                    <?php foreach ($cycles as $c): ?>
                        <option value="<?= $c->id; ?>" <?= $cycleIdFilter === $c->id ? 'selected' : ''; ?>>
                            Cycle #<?= $c->id; ?>: <?= htmlspecialchars($c->crop->crop_name ?? 'Crop', ENT_QUOTES, 'UTF-8'); ?>
                        </option>
                    <?php endforeach; ?>
                </select>
                <button type="submit" class="btn-primary-sm">Filter</button>
                <?php if ($cycleIdFilter > 0): ?>
                    <a href="log_puhunan.php" class="btn-text">Reset</a>
                <?php endif; ?>
            </form>
        </div>

        <?php if ($expenses->isEmpty()): ?>
            <p style="color: rgba(30, 42, 46, 0.7); text-align: center; padding: 20px 0;">No expense logs recorded for the selected cycle.</p>
        <?php else: ?>
            <div class="table-responsive">
                <table class="data-table">
                    <thead>
                        <tr>
                            <th>Log ID</th>
                            <th>Cycle</th>
                            <th>Category</th>
                            <th>Worker / Laborer</th>
                            <th>Amount</th>
                            <th>Expense Date</th>
                            <th>Timestamp Recorded</th>
                        </tr>
                    </thead>
                    <tbody>
                        <?php foreach ($expenses as $exp): ?>
                            <tr>
                                <td><strong>#<?= $exp->id; ?></strong></td>
                                <td>
                                    <a href="cycle_details.php?id=<?= $exp->cycle_id; ?>" style="color: #0B3C49; text-decoration: underline;">
                                        Cycle #<?= $exp->cycle_id; ?>
                                    </a>
                                    (<?= htmlspecialchars($exp->cycle->crop->crop_name ?? 'Crop', ENT_QUOTES, 'UTF-8'); ?>)
                                </td>
                                <td><span class="badge" style="background-color: #0B3C49;"><?= htmlspecialchars($exp->category, ENT_QUOTES, 'UTF-8'); ?></span></td>
                                <td><?= $exp->worker ? htmlspecialchars($exp->worker->name, ENT_QUOTES, 'UTF-8') : '<em style="color: rgba(30, 42, 46, 0.6);">General Farm Overhead</em>'; ?></td>
                                <td><strong style="color: #0B3C49;">PHP <?= number_format((float)$exp->amount, 2); ?></strong></td>
                                <td><?= htmlspecialchars((string)$exp->expense_date, ENT_QUOTES, 'UTF-8'); ?></td>
                                <td><small style="color: rgba(30, 42, 46, 0.75);"><?= htmlspecialchars((string)$exp->input_date, ENT_QUOTES, 'UTF-8'); ?></small></td>
                            </tr>
                        <?php endforeach; ?>
                    </tbody>
                </table>
            </div>
        <?php endif; ?>
    </div>

    <div style="margin-top: 24px; margin-bottom: 24px; display: flex; gap: 16px; align-items: center;">
        <a href="harvest_breakdown.php" class="btn-primary-sm">Next: Seasonal Harvest Breakdown &rarr;</a>
        <a href="index.php" class="btn-text">Return to Seller Dashboard</a>
    </div>

    <footer class="site-footer">
        <p><small>&copy; <?= date('Y'); ?> CropDirect Farm Accounting Module</small></p>
    </footer>
    </main></div>
</body>
</html>
