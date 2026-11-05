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
    <title>CropDirect - Log Puhunan (Production Cost Log)</title>
</head>
<body>
    <h1>Log Puhunan (Production Cost Log)</h1>
    <?php render_nav('../'); ?>

    <h2>Record Agricultural Production Expenses</h2>
    <p>Track every peso invested into land preparation, seed procurement, fertilizer, labor wages, irrigation, and harvesting to accurately compute cost-of-production per kg.</p>

    <form method="POST" action="log_puhunan.php">
        <input type="hidden" name="action" value="log_expense">

        <fieldset>
            <legend><strong>New Puhunan Cost Entry</strong></legend>

            <p>
                <label for="cycle_id">Farming Cycle:*</label><br>
                <select id="cycle_id" name="cycle_id" required>
                    <option value="">-- Choose Farming Cycle --</option>
                    <?php foreach ($cycles as $c): ?>
                        <option value="<?= $c->id; ?>" <?= $cycleIdFilter === $c->id ? 'selected' : ''; ?>>
                            Cycle #<?= $c->id; ?>: <?= htmlspecialchars($c->crop->crop_name ?? 'Mango Tree', ENT_QUOTES, 'UTF-8'); ?> 
                            (<?= $c->tree_count ? $c->tree_count . ' trees, ' : ''; ?><?= htmlspecialchars((string)$c->date_from, ENT_QUOTES, 'UTF-8'); ?> to <?= htmlspecialchars((string)$c->date_to, ENT_QUOTES, 'UTF-8'); ?>) - <?= strtoupper($c->status ?? 'ACTIVE'); ?>
                        </option>
                    <?php endforeach; ?>
                </select>
            </p>

            <p>
                <label for="category">Cost Category (Expenses for Different Things):*</label><br>
                <select id="category" name="category" required>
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
            </p>

            <p>
                <label for="worker_id">Assigned Worker (Optional):</label><br>
                <select id="worker_id" name="worker_id">
                    <option value="">-- None / General Farm Cost --</option>
                    <?php foreach ($workers as $w): ?>
                        <option value="<?= $w->id; ?>"><?= htmlspecialchars($w->name, ENT_QUOTES, 'UTF-8'); ?> (Rate: PHP <?= number_format((float)$w->salary, 2); ?>)</option>
                    <?php endforeach; ?>
                </select>
            </p>

            <p>
                <label for="amount">Expense Amount (PHP):*</label><br>
                <input type="number" id="amount" name="amount" step="0.01" min="1" placeholder="e.g. 7500.00" required>
            </p>

            <p>
                <label for="expense_date">Date of Expense:*</label><br>
                <input type="date" id="expense_date" name="expense_date" value="<?= date('Y-m-d'); ?>" required>
            </p>

            <p>
                <button type="submit">Log Cost Entry to Cycle</button>
            </p>
        </fieldset>
    </form>

    <hr>
    <h2>Recorded Expenses Ledger</h2>
    <form method="GET" action="log_puhunan.php">
        <p>
            <label for="filter_cycle">Filter by Cycle:</label>
            <select id="filter_cycle" name="cycle_id" onchange="this.form.submit();">
                <option value="0">-- All Farming Cycles --</option>
                <?php foreach ($cycles as $c): ?>
                    <option value="<?= $c->id; ?>" <?= $cycleIdFilter === $c->id ? 'selected' : ''; ?>>
                        Cycle #<?= $c->id; ?>: <?= htmlspecialchars($c->crop->crop_name ?? 'Crop', ENT_QUOTES, 'UTF-8'); ?>
                    </option>
                <?php endforeach; ?>
            </select>
            <button type="submit">Filter</button>
        </p>
    </form>

    <p><strong>Total Logged Costs in Selection: PHP <?= number_format((float)$totalExpensesLogged, 2); ?></strong></p>

    <?php if ($expenses->isEmpty()): ?>
        <p>No expense logs recorded for the selected cycle.</p>
    <?php else: ?>
        <table border="1" cellpadding="6" cellspacing="0">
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
                        <td>#<?= $exp->id; ?></td>
                        <td><a href="cycle_details.php?id=<?= $exp->cycle_id; ?>">Cycle #<?= $exp->cycle_id; ?></a> (<?= htmlspecialchars($exp->cycle->crop->crop_name ?? 'Crop', ENT_QUOTES, 'UTF-8'); ?>)</td>
                        <td><?= htmlspecialchars($exp->category, ENT_QUOTES, 'UTF-8'); ?></td>
                        <td><?= $exp->worker ? htmlspecialchars($exp->worker->name, ENT_QUOTES, 'UTF-8') : '<em>General Farm Overhead</em>'; ?></td>
                        <td>PHP <?= number_format((float)$exp->amount, 2); ?></td>
                        <td><?= htmlspecialchars((string)$exp->expense_date, ENT_QUOTES, 'UTF-8'); ?></td>
                        <td><?= htmlspecialchars((string)$exp->input_date, ENT_QUOTES, 'UTF-8'); ?></td>
                    </tr>
                <?php endforeach; ?>
            </tbody>
        </table>
    <?php endif; ?>

    <hr>
    <p>
        <a href="harvest_breakdown.php">Next: Seasonal Harvest Breakdown &rarr;</a> | 
        <a href="index.php">Return to Seller Dashboard</a>
    </p>

    <hr>
    <p><small>&copy; <?= date('Y'); ?> CropDirect Farm Accounting Module</small></p>
</body>
</html>
