<?php
require_once __DIR__ . '/../init.php';

use App\Models\Cycle;
use App\Models\CycleCalculator;
use App\Models\Crop;
use App\Models\Worker;
use App\Models\Stock;
use App\Models\Listing;
use App\Models\Offer;

$user = require_role(['manager'], '../');

// Handle New Cycle Creation
if (($_SERVER['REQUEST_METHOD'] ?? 'GET') === 'POST' && isset($_POST['action']) && $_POST['action'] === 'create_cycle') {
    $cropId = !empty($_POST['crop_id']) ? (int)$_POST['crop_id'] : null;
    $newCropName = trim($_POST['new_crop_name'] ?? '');

    if (!empty($newCropName)) {
        $crop = Crop::firstOrCreate(['crop_name' => $newCropName]);
        $cropId = $crop->id;
    }

    $totalPuhunan = (float)($_POST['total_puhunan'] ?? 0);
    $targetProfit = (float)($_POST['target_profit'] ?? 0);
    $status = trim($_POST['status'] ?? 'active');
    $dateFrom = $_POST['date_from'] ?: date('Y-m-d');
    $dateTo = $_POST['date_to'] ?: date('Y-m-d', strtotime('+90 days'));

    if (!$cropId) {
        set_flash('error', "Please select an existing crop or enter a new crop name.");
    } elseif ($totalPuhunan <= 0) {
        set_flash('error', "Please enter a valid initial capital (Puhunan).");
    } elseif (strtotime($dateTo) < strtotime($dateFrom)) {
        set_flash('error', "End date cannot be earlier than start date.");
    } else {
        $cycle = Cycle::create([
            'crop_id' => $cropId,
            'farmer_id' => $user->id,
            'total_puhunan' => $totalPuhunan,
            'status' => $status,
            'target_profit' => $targetProfit,
            'date_from' => $dateFrom,
            'date_to' => $dateTo,
        ]);

        $desiredProfit = !empty($_POST['desired_profit']) ? (float)$_POST['desired_profit'] : $targetProfit;
        $expectedYield = !empty($_POST['expected_yield_kg']) ? (float)$_POST['expected_yield_kg'] : null;
        $targetPrice = !empty($_POST['target_selling_price_per_kg']) ? (float)$_POST['target_selling_price_per_kg'] : null;
        $roi = ($totalPuhunan > 0) ? round(($desiredProfit / $totalPuhunan) * 100, 2) : 0;

        CycleCalculator::create([
            'cycle_id' => $cycle->id,
            'desired_profit' => $desiredProfit,
            'expected_yield_kg' => $expectedYield,
            'target_selling_price_per_kg' => $targetPrice,
            'projected_roi_percentage' => $roi,
            'created_at' => now(),
        ]);

        $cName = Crop::find($cropId)->crop_name ?? 'Crop';
        set_flash('success', "New cycle #{$cycle->id} ({$cName}) created successfully!");
        header("Location: index.php");
        exit;
    }
}

// Fetch Manager Data
$cycles = Cycle::where('farmer_id', $user->id)
    ->with(['crop', 'calculator', 'expenses', 'stocks'])
    ->orderBy('id', 'desc')
    ->get();

$allCrops = Crop::orderBy('crop_name', 'asc')->get();

$stocks = Stock::whereHas('cycle', function ($q) use ($user) {
    $q->where('farmer_id', $user->id);
})->get();

$listings = Listing::whereHas('stock.cycle', function ($q) use ($user) {
    $q->where('farmer_id', $user->id);
})->with(['stock.cycle.crop', 'offers'])->orderBy('id', 'desc')->get();

$pendingOffers = Offer::whereHas('listing.stock.cycle', function ($q) use ($user) {
    $q->where('farmer_id', $user->id);
})->where('status', 'pending')->with(['buyer', 'listing.stock.cycle.crop'])->get();

$totalHarvestedKg = $stocks->sum('quantity_harvested_kg');
$totalRemainingKg = $stocks->sum('quantity_remaining_kg');
$totalPuhunanInvested = $cycles->sum('total_puhunan');
?>
<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <title>CropDirect - Seller / Operator Dashboard</title>
</head>
<body>
    <h1>Seller / Operator Dashboard</h1>
    <?php render_nav('../'); ?>

    <h2>Welcome, <?= htmlspecialchars($user->full_name, ENT_QUOTES, 'UTF-8'); ?>!</h2>
    <p>Role: <strong>Seller / Farm Operator (Manager)</strong> | Verification: <strong><?= strtoupper(htmlspecialchars($user->verification ?? 'VERIFIED', ENT_QUOTES, 'UTF-8')); ?></strong></p>

    <h2>Farm & Commercial Operations Summary</h2>
    <table border="1" cellpadding="6" cellspacing="0">
        <thead>
            <tr>
                <th>Active Cycles</th>
                <th>Harvested Stock (Total)</th>
                <th>Remaining Stockpile</th>
                <th>Active Listings</th>
                <th>Pending Private Bids</th>
                <th>Total Puhunan Logged</th>
            </tr>
        </thead>
        <tbody>
            <tr>
                <td><?= $cycles->where('status', 'active')->count(); ?> active / <?= $cycles->count(); ?> total</td>
                <td><?= number_format((float)$totalHarvestedKg, 2); ?> kg</td>
                <td><strong><?= number_format((float)$totalRemainingKg, 2); ?> kg</strong></td>
                <td><?= $listings->where('status', 'available')->count(); ?></td>
                <td><strong><?= $pendingOffers->count(); ?> pending</strong></td>
                <td>PHP <?= number_format((float)$totalPuhunanInvested, 2); ?></td>
            </tr>
        </tbody>
    </table>

    <br>
    <h3>Seller Workflow Navigation:</h3>
    <ul>
        <li><a href="log_puhunan.php"><strong>15. Log Puhunan (Cost Log):</strong> Record seeds, fertilizer, labor wages, machinery, and production expenses</a></li>
        <li><a href="harvest_breakdown.php"><strong>16. Seasonal Harvest Breakdown:</strong> Break harvest lots into Class A, B, and C stock lots</a></li>
        <li><a href="post_listing.php"><strong>17. Post Listing:</strong> Create marketplace listings with asking prices and transportation terms</a></li>
        <li><a href="my_listings.php"><strong>18. My Listings:</strong> Manage, edit asking rates, or relist produce</a></li>
        <li><a href="review_bids.php"><strong>19. Review Private Bids:</strong> Compare buyer bids against your cost-of-production for true net profit</a></li>
        <li><a href="inventory.php"><strong>20. Inventory / Stockpile:</strong> Track real-time stock balances and log direct farm sales</a></li>
        <li><a href="../deal.php"><strong>Deal & Negotiation Workspace:</strong> Review accepted contracts and manage terms</a></li>
        <li><a href="../payment.php"><strong>Payment Tracking:</strong> Monitor down payments and final settlements</a></li>
        <li><a href="../receipt.php"><strong>Transaction History:</strong> Historical invoices and receipts of completed sales</a></li>
    </ul>

    <hr>
    <h2>Start a New Farming Cycle</h2>
    <form method="POST" action="index.php">
        <input type="hidden" name="action" value="create_cycle">

        <fieldset>
            <legend><strong>Cycle Details & Projections</strong></legend>

            <p>
                <label for="crop_id">Select Existing Crop:</label><br>
                <select id="crop_id" name="crop_id">
                    <option value="">-- Choose a Crop --</option>
                    <?php foreach ($allCrops as $cropItem): ?>
                        <option value="<?= $cropItem->id; ?>"><?= htmlspecialchars($cropItem->crop_name, ENT_QUOTES, 'UTF-8'); ?></option>
                    <?php endforeach; ?>
                </select>
                <br>
                <small>Or enter new crop name:</small><br>
                <input type="text" name="new_crop_name" placeholder="e.g. Garlic, Squash, Bell Pepper">
            </p>

            <p>
                <label for="date_from">Cycle Start Date:*</label><br>
                <input type="date" id="date_from" name="date_from" value="<?= date('Y-m-d'); ?>" required>
            </p>

            <p>
                <label for="date_to">Projected Harvest Date:*</label><br>
                <input type="date" id="date_to" name="date_to" value="<?= date('Y-m-d', strtotime('+90 days')); ?>" required>
            </p>

            <p>
                <label for="total_puhunan">Total Capital / Puhunan (PHP):*</label><br>
                <input type="number" id="total_puhunan" name="total_puhunan" step="0.01" min="1" placeholder="e.g. 50000.00" required>
            </p>

            <p>
                <label for="target_profit">Target Profit (PHP):*</label><br>
                <input type="number" id="target_profit" name="target_profit" step="0.01" min="0" placeholder="e.g. 35000.00" required>
            </p>

            <p>
                <label for="expected_yield_kg">Expected Harvest Yield (kg):</label><br>
                <input type="number" id="expected_yield_kg" name="expected_yield_kg" step="0.01" min="1" placeholder="e.g. 3000.00">
            </p>

            <p>
                <label for="target_selling_price_per_kg">Target Selling Price / kg (PHP):</label><br>
                <input type="number" id="target_selling_price_per_kg" name="target_selling_price_per_kg" step="0.01" min="1" placeholder="e.g. 30.00">
            </p>

            <p>
                <button type="submit">Create Farming Cycle</button>
            </p>
        </fieldset>
    </form>

    <hr>
    <h2>Pending Private Bids Awaiting Your Decision</h2>
    <?php if ($pendingOffers->isEmpty()): ?>
        <p>No pending private bids at this time.</p>
    <?php else: ?>
        <table border="1" cellpadding="6" cellspacing="0">
            <thead>
                <tr>
                    <th>Offer ID</th>
                    <th>Crop</th>
                    <th>Bidder</th>
                    <th>Bid Price / kg</th>
                    <th>Asking Price / kg</th>
                    <th>Volume (kg)</th>
                    <th>Action</th>
                </tr>
            </thead>
            <tbody>
                <?php foreach ($pendingOffers as $po): ?>
                    <tr>
                        <td>#<?= $po->id; ?></td>
                        <td><?= htmlspecialchars($po->listing->stock->cycle->crop->crop_name ?? 'Crop', ENT_QUOTES, 'UTF-8'); ?></td>
                        <td><?= htmlspecialchars($po->buyer->full_name ?? 'Bidder', ENT_QUOTES, 'UTF-8'); ?></td>
                        <td><strong>PHP <?= number_format((float)$po->offered_price_per_kg, 2); ?></strong></td>
                        <td>PHP <?= number_format((float)$po->listing->asking_price_per_kg, 2); ?></td>
                        <td><?= number_format((float)$po->listing->quantity_kg, 2); ?></td>
                        <td>
                            <a href="review_bids.php?listing_id=<?= $po->listing_id; ?>"><strong>Review True Net Profit & Decide &rarr;</strong></a>
                        </td>
                    </tr>
                <?php endforeach; ?>
            </tbody>
        </table>
    <?php endif; ?>

    <hr>
    <h2>Your Farming Cycles</h2>
    <?php if ($cycles->isEmpty()): ?>
        <p>No farming cycles recorded. Use the form above to add your first cycle.</p>
    <?php else: ?>
        <table border="1" cellpadding="6" cellspacing="0">
            <thead>
                <tr>
                    <th>Cycle ID</th>
                    <th>Crop</th>
                    <th>Duration</th>
                    <th>Capital (Puhunan)</th>
                    <th>Target Profit</th>
                    <th>Logged Costs</th>
                    <th>Status</th>
                    <th>Cycle Operations</th>
                </tr>
            </thead>
            <tbody>
                <?php foreach ($cycles as $c): ?>
                    <tr>
                        <td>#<?= $c->id; ?></td>
                        <td><strong><?= htmlspecialchars($c->crop->crop_name ?? 'Crop', ENT_QUOTES, 'UTF-8'); ?></strong></td>
                        <td><?= htmlspecialchars((string)$c->date_from, ENT_QUOTES, 'UTF-8'); ?> to <?= htmlspecialchars((string)$c->date_to, ENT_QUOTES, 'UTF-8'); ?></td>
                        <td>PHP <?= number_format((float)$c->total_puhunan, 2); ?></td>
                        <td>PHP <?= number_format((float)$c->target_profit, 2); ?></td>
                        <td>PHP <?= number_format((float)$c->expenses->sum('amount'), 2); ?></td>
                        <td><?= strtoupper(htmlspecialchars($c->status ?? 'ACTIVE', ENT_QUOTES, 'UTF-8')); ?></td>
                        <td>
                            <a href="log_puhunan.php?cycle_id=<?= $c->id; ?>">Log Costs</a> | 
                            <a href="harvest_breakdown.php">Harvest Breakdown</a>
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
