<?php
require_once __DIR__ . '/../init.php';

use App\Models\Stock;
use App\Models\LocalBuy;
use App\Models\Deal;

$user = require_role(['manager'], '../');

// Handle Local Direct Buy / Stock Reduction
if (($_SERVER['REQUEST_METHOD'] ?? 'GET') === 'POST' && isset($_POST['action']) && $_POST['action'] === 'log_local_sale') {
    $stockId = (int)($_POST['stock_id'] ?? 0);
    $soldQty = (float)($_POST['quantity'] ?? 0);
    $soldPrice = (float)($_POST['price_per_kg'] ?? 0);

    $stock = Stock::where('id', $stockId)->whereHas('cycle', function ($q) use ($user) {
        $q->where('farmer_id', $user->id);
    })->with('cycle.crop')->first();

    if (!$stock) {
        set_flash('error', "Invalid stock selected.");
    } elseif ($soldQty <= 0 || $soldQty > (float)$stock->quantity_remaining_kg) {
        set_flash('error', "Sold quantity must be greater than 0 and cannot exceed current stockpile balance (" . number_format((float)$stock->quantity_remaining_kg, 2) . " kg).");
    } elseif ($soldPrice <= 0) {
        set_flash('error', "Please enter a valid price per kg.");
    } else {
        // Record local buy
        LocalBuy::create([
            'stock_id' => $stock->id,
            'quantity' => $soldQty,
            'price_per_kg' => $soldPrice,
        ]);

        // Reduce stock in stockpile
        $stock->quantity_remaining_kg = max(0, (float)$stock->quantity_remaining_kg - $soldQty);
        $stock->save();

        $cName = $stock->cycle->crop->crop_name ?? 'Produce';
        set_flash('success', "Sale of " . number_format($soldQty, 2) . " kg {$cName} recorded. Stockpile reduced accordingly!");
        header("Location: inventory.php");
        exit;
    }
}

$stocks = Stock::whereHas('cycle', function ($q) use ($user) {
        $q->where('farmer_id', $user->id);
    })
    ->with([
        'cycle.crop',
        'localBuys',
        'listings.offers.deals.payments'
    ])
    ->orderBy('id', 'desc')
    ->get();

$totalHarvestedAll = $stocks->sum('quantity_harvested_kg');
$totalRemainingAll = $stocks->sum('quantity_remaining_kg');
$totalSoldOrAllocated = max(0, $totalHarvestedAll - $totalRemainingAll);
?>
<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <title>CropDirect - Stockpile Inventory Management</title>
</head>
<body>
    <h1>Inventory / Stockpile Management</h1>
    <?php render_nav('../'); ?>

    <h2>Current Warehouse Stockpile & Depletion Tracker</h2>
    <p>Real-time inventory levels of harvested crops. Stock quantities are automatically deducted upon fulfillment and payment confirmation of marketplace deals or direct off-farm sales.</p>

    <table border="1" cellpadding="6" cellspacing="0">
        <thead>
            <tr>
                <th>Total Volume Harvested</th>
                <th>Volume Sold / Dispatched</th>
                <th>Current Remaining Stockpile</th>
                <th>Stock Lots Active</th>
            </tr>
        </thead>
        <tbody>
            <tr>
                <td><?= number_format((float)$totalHarvestedAll, 2); ?> kg</td>
                <td><?= number_format((float)$totalSoldOrAllocated, 2); ?> kg</td>
                <td><strong><?= number_format((float)$totalRemainingAll, 2); ?> kg</strong></td>
                <td><?= $stocks->count(); ?></td>
            </tr>
        </tbody>
    </table>

    <hr>
    <h2>Stock Lots Overview</h2>
    <?php if ($stocks->isEmpty()): ?>
        <p>No inventory found. Break down a harvest to initialize your stock lots.</p>
        <p><a href="harvest_breakdown.php">Go to Seasonal Harvest Breakdown</a></p>
    <?php else: ?>
        <table border="1" cellpadding="6" cellspacing="0">
            <thead>
                <tr>
                    <th>Stock Lot ID</th>
                    <th>Crop & Cycle</th>
                    <th>Quality Grade</th>
                    <th>Harvested (kg)</th>
                    <th>Remaining in Stockpile (kg)</th>
                    <th>Status</th>
                    <th>Quick Actions</th>
                </tr>
            </thead>
            <tbody>
                <?php foreach ($stocks as $item): ?>
                    <?php
                        $cropName = $item->cycle->crop->crop_name ?? 'Crop';
                        $harvested = (float)$item->quantity_harvested_kg;
                        $remaining = (float)$item->quantity_remaining_kg;
                    ?>
                    <tr>
                        <td>#<?= $item->id; ?></td>
                        <td><strong><?= htmlspecialchars($cropName, ENT_QUOTES, 'UTF-8'); ?></strong> (<a href="cycle_details.php?id=<?= $item->cycle_id; ?>">Cycle #<?= $item->cycle_id; ?></a>)</td>
                        <td><?= htmlspecialchars($item->quality_grade ?? 'Standard', ENT_QUOTES, 'UTF-8'); ?></td>
                        <td><?= number_format($harvested, 2); ?> kg</td>
                        <td><strong><?= number_format($remaining, 2); ?> kg</strong></td>
                        <td>
                            <?php if ($remaining <= 0): ?>
                                <em>DEPLETED / SOLD OUT</em>
                            <?php elseif ($remaining < ($harvested * 0.2)): ?>
                                <strong>LOW STOCK</strong>
                            <?php else: ?>
                                IN STOCK
                            <?php endif; ?>
                        </td>
                        <td>
                            <?php if ($remaining > 0): ?>
                                <a href="post_listing.php?stock_id=<?= $item->id; ?>">Post Listing</a>
                            <?php else: ?>
                                <em>All volume dispatched</em>
                            <?php endif; ?>
                        </td>
                    </tr>
                <?php endforeach; ?>
            </tbody>
        </table>
    <?php endif; ?>

    <hr>
    <h2>Log Direct / Local Farm-Gate Sale</h2>
    <p>Record a direct local cash sale to immediately reduce your physical stockpile:</p>

    <form method="POST" action="inventory.php">
        <input type="hidden" name="action" value="log_local_sale">

        <fieldset>
            <legend><strong>Direct Sale Entry</strong></legend>

            <p>
                <label for="stock_id">Select Stock Lot:*</label><br>
                <select id="stock_id" name="stock_id" required>
                    <option value="">-- Choose Stock Lot --</option>
                    <?php foreach ($stocks as $s): ?>
                        <?php if ((float)$s->quantity_remaining_kg > 0): ?>
                            <option value="<?= $s->id; ?>">
                                Lot #<?= $s->id; ?>: <?= htmlspecialchars($s->cycle->crop->crop_name ?? 'Crop', ENT_QUOTES, 'UTF-8'); ?> (<?= number_format((float)$s->quantity_remaining_kg, 2); ?> kg remaining)
                            </option>
                        <?php endif; ?>
                    <?php endforeach; ?>
                </select>
            </p>

            <p>
                <label for="quantity">Quantity Sold (kg):*</label><br>
                <input type="number" id="quantity" name="quantity" step="0.01" min="1" placeholder="e.g. 100.00" required>
            </p>

            <p>
                <label for="price_per_kg">Sale Price (PHP per kg):*</label><br>
                <input type="number" id="price_per_kg" name="price_per_kg" step="0.01" min="1" placeholder="e.g. 52.00" required>
            </p>

            <p>
                <button type="submit">Record Sale & Deduct Stock</button>
            </p>
        </fieldset>
    </form>

    <hr>
    <p>
        <a href="harvest_breakdown.php">Harvest Breakdown</a> | 
        <a href="post_listing.php">Post Listing</a> | 
        <a href="review_bids.php">Review Private Bids</a> | 
        <a href="index.php">Return to Seller Dashboard</a>
    </p>

    <hr>
    <p><small>&copy; <?= date('Y'); ?> CropDirect Inventory & Stockpile Systems</small></p>
</body>
</html>
