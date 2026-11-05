<?php
require_once __DIR__ . '/../init.php';

use App\Models\Cycle;
use App\Models\Stock;

$user = require_role(['manager'], '../');

// Handle Breakdown Submission
if (($_SERVER['REQUEST_METHOD'] ?? 'GET') === 'POST' && isset($_POST['action']) && $_POST['action'] === 'create_stock_lot') {
    $cycleId = (int)($_POST['cycle_id'] ?? 0);
    $quantityHarvested = (float)($_POST['quantity_harvested_kg'] ?? 0);
    $qualityGrade = trim($_POST['quality_grade'] ?? 'Class A');
    $markHarvested = (int)($_POST['mark_cycle_harvested'] ?? 0) === 1;

    $cycle = Cycle::where('id', $cycleId)->where('farmer_id', $user->id)->first();

    if (!$cycle) {
        set_flash('error', "Invalid cycle selected. Please select a valid cycle from your farm.");
    } elseif ($quantityHarvested <= 0) {
        set_flash('error', "Please enter a valid harvest volume in kilograms.");
    } else {
        $stock = Stock::create([
            'cycle_id' => $cycle->id,
            'quantity_harvested_kg' => $quantityHarvested,
            'quantity_remaining_kg' => $quantityHarvested,
            'quality_grade' => $qualityGrade,
        ]);

        if ($markHarvested) {
            $cycle->status = 'harvested';
            $cycle->save();
        }

        $cName = $cycle->crop->crop_name ?? 'Crop';
        set_flash('success', "Stock lot #{$stock->id} created: " . number_format($quantityHarvested, 2) . " kg of {$cName} ({$qualityGrade}) successfully added to your inventory!");
        header("Location: harvest_breakdown.php");
        exit;
    }
}

$cycleIdFilter = isset($_GET['cycle_id']) ? (int)$_GET['cycle_id'] : 0;
$cycles = Cycle::where('farmer_id', $user->id)->with('crop')->orderBy('id', 'desc')->get();

$stockLots = Stock::whereHas('cycle', function ($q) use ($user) {
        $q->where('farmer_id', $user->id);
    })
    ->with(['cycle.crop', 'listings'])
    ->orderBy('id', 'desc')
    ->get();
?>
<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <title>CropDirect - Seasonal Harvest Breakdown</title>
</head>
<body>
    <h1>Seasonal Harvest Breakdown</h1>
    <?php render_nav('../'); ?>

    <h2>Break Overall Harvest into Stock Lots</h2>
    <p>Categorize your seasonal farm yield into distinct graded stock lots (Class A, Class B, Class C) for inventory allocation and marketplace listing.</p>

    <form method="POST" action="harvest_breakdown.php">
        <input type="hidden" name="action" value="create_stock_lot">

        <fieldset>
            <legend><strong>New Harvest Lot Breakdown</strong></legend>

            <p>
                <label for="cycle_id">Source Farming Cycle:*</label><br>
                <select id="cycle_id" name="cycle_id" required>
                    <option value="">-- Select Cycle --</option>
                    <?php foreach ($cycles as $c): ?>
                        <option value="<?= $c->id; ?>" <?= ($cycleIdFilter === $c->id) ? 'selected' : ''; ?>>
                            Cycle #<?= $c->id; ?>: <?= htmlspecialchars($c->crop->crop_name ?? 'Mango Tree', ENT_QUOTES, 'UTF-8'); ?> 
                            (<?= $c->tree_count ? $c->tree_count . ' trees, ' : ''; ?><?= htmlspecialchars((string)$c->date_from, ENT_QUOTES, 'UTF-8'); ?> to <?= htmlspecialchars((string)$c->date_to, ENT_QUOTES, 'UTF-8'); ?>) - <?= strtoupper($c->status ?? 'ACTIVE'); ?>
                        </option>
                    <?php endforeach; ?>
                </select>
            </p>

            <p>
                <label for="quality_grade">Quality Lot Grade (How many harvested per grade):*</label><br>
                <select id="quality_grade" name="quality_grade" required>
                    <option value="Class A">Class A - Premium / Export Quality (Large/Medium, blemish-free table fruit)</option>
                    <option value="Class B">Class B - Standard Commercial / Supermarket Grade (Good commercial table fruit)</option>
                    <option value="Class C">Class C - Processing / Industrial Grade (Dried mango, purée, juice)</option>
                    <option value="Organic Certified">Organic Certified Grade</option>
                </select>
            </p>

            <p>
                <label for="quantity_harvested_kg">Lot Harvest Volume (in Kilograms):*</label><br>
                <input type="number" id="quantity_harvested_kg" name="quantity_harvested_kg" step="0.01" min="1" placeholder="e.g. 1500.00" required>
            </p>

            <p>
                <label>
                    <input type="checkbox" name="mark_cycle_harvested" value="1" checked>
                    Mark this farming cycle status as <strong>Harvested</strong>
                </label>
            </p>

            <p>
                <button type="submit">Create Graded Stock Lot</button>
            </p>
        </fieldset>
    </form>

    <hr>
    <h2>Current Stock Lots</h2>
    <?php if ($stockLots->isEmpty()): ?>
        <p>No harvest breakdown lots recorded yet. Use the form above to break down your harvest.</p>
    <?php else: ?>
        <table border="1" cellpadding="6" cellspacing="0">
            <thead>
                <tr>
                    <th>Stock Lot ID</th>
                    <th>Cycle Ref</th>
                    <th>Crop Name</th>
                    <th>Quality Classification</th>
                    <th>Total Harvested (kg)</th>
                    <th>Remaining Stock (kg)</th>
                    <th>Active Listings</th>
                    <th>Actions</th>
                </tr>
            </thead>
            <tbody>
                <?php foreach ($stockLots as $lot): ?>
                    <?php
                        $cName = $lot->cycle->crop->crop_name ?? 'Crop';
                        $harvested = (float)$lot->quantity_harvested_kg;
                        $remaining = (float)$lot->quantity_remaining_kg;
                        $listingsCount = $lot->listings->count();
                    ?>
                    <tr>
                        <td>#<?= $lot->id; ?></td>
                        <td><a href="cycle_details.php?id=<?= $lot->cycle_id; ?>">Cycle #<?= $lot->cycle_id; ?></a></td>
                        <td><strong><?= htmlspecialchars($cName, ENT_QUOTES, 'UTF-8'); ?></strong></td>
                        <td><?= htmlspecialchars($lot->quality_grade ?? 'Standard', ENT_QUOTES, 'UTF-8'); ?></td>
                        <td><?= number_format($harvested, 2); ?> kg</td>
                        <td><strong><?= number_format($remaining, 2); ?> kg</strong></td>
                        <td><?= $listingsCount; ?> listing(s)</td>
                        <td>
                            <?php if ($remaining > 0): ?>
                                <a href="post_listing.php?stock_id=<?= $lot->id; ?>&cycle_id=<?= $lot->cycle_id; ?>"><strong>Post Marketplace Listing &rarr;</strong></a>
                            <?php else: ?>
                                <em>Sold Out</em>
                            <?php endif; ?>
                            | <a href="inventory.php">Inventory</a>
                        </td>
                    </tr>
                <?php endforeach; ?>
            </tbody>
        </table>
    <?php endif; ?>

    <hr>
    <p>
        <a href="post_listing.php">Next: Post Listing from Stock &rarr;</a> | 
        <a href="inventory.php">View Stockpile Inventory</a> | 
        <a href="index.php">Return to Seller Dashboard</a>
    </p>

    <hr>
    <p><small>&copy; <?= date('Y'); ?> CropDirect Harvest Management</small></p>
</body>
</html>
