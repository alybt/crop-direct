<?php
require_once __DIR__ . '/../init.php';

use App\Models\Stock;
use App\Models\Listing;

$user = require_role(['manager'], '../');
$stockId = isset($_GET['stock_id']) ? (int)$_GET['stock_id'] : 0;

// Handle Listing Creation
if (($_SERVER['REQUEST_METHOD'] ?? 'GET') === 'POST' && isset($_POST['action']) && $_POST['action'] === 'create_listing') {
    $pStockId = (int)($_POST['stock_id'] ?? 0);
    $quantityKg = (float)($_POST['quantity_kg'] ?? 0);
    $askingPrice = (float)($_POST['asking_price_per_kg'] ?? 0);
    $isTransportation = (int)($_POST['is_transportation_avail'] ?? 0) === 1;

    // Check ownership
    $stock = Stock::where('id', $pStockId)->whereHas('cycle', function ($q) use ($user) {
        $q->where('farmer_id', $user->id);
    })->with('cycle.crop')->first();

    if (!$stock) {
        set_flash('error', "Invalid stock lot selected. You can only create listings from your own harvested stock.");
    } elseif ($quantityKg <= 0 || $quantityKg > (float)$stock->quantity_remaining_kg) {
        set_flash('error', "Listing quantity must be between 1 and the remaining stock (" . number_format((float)$stock->quantity_remaining_kg, 2) . " kg).");
    } elseif ($askingPrice <= 0) {
        set_flash('error', "Please specify a positive asking price per kilogram.");
    } else {
        $listing = Listing::create([
            'stock_id' => $stock->id,
            'quantity_kg' => $quantityKg,
            'asking_price_per_kg' => $askingPrice,
            'is_transportation_avail' => $isTransportation,
            'status' => 'available',
        ]);

        $cName = $stock->cycle->crop->crop_name ?? 'Crop';
        set_flash('success', "Marketplace listing #{$listing->id} for " . number_format($quantityKg, 2) . " kg of {$cName} at PHP " . number_format($askingPrice, 2) . "/kg published successfully!");
        header("Location: my_listings.php");
        exit;
    }
}

$availableStocks = Stock::whereHas('cycle', function ($q) use ($user) {
        $q->where('farmer_id', $user->id);
    })
    ->where('quantity_remaining_kg', '>', 0)
    ->with('cycle.crop')
    ->orderBy('id', 'desc')
    ->get();

$selectedStock = $stockId > 0 ? Stock::with('cycle.crop')->find($stockId) : null;
?>
<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <title>CropDirect - Post Marketplace Listing</title>
</head>
<body>
    <h1>Post Marketplace Listing</h1>
    <?php render_nav('../'); ?>

    <h2>Create Listing from Harvested Stock</h2>
    <p>Convert your warehouse stock into live marketplace listings where verified bidders can submit private offers.</p>

    <form method="POST" action="post_listing.php">
        <input type="hidden" name="action" value="create_listing">

        <fieldset>
            <legend><strong>Produce Listing Form</strong></legend>

            <p>
                <label for="stock_id">Select Stock Lot:*</label><br>
                <select id="stock_id" name="stock_id" required>
                    <option value="">-- Choose Stock Lot --</option>
                    <?php foreach ($availableStocks as $stk): ?>
                        <option value="<?= $stk->id; ?>" <?= ($selectedStock && $selectedStock->id === $stk->id) ? 'selected' : ''; ?>>
                            Lot #<?= $stk->id; ?>: <?= htmlspecialchars($stk->cycle->crop->crop_name ?? 'Crop', ENT_QUOTES, 'UTF-8'); ?> 
                            (<?= htmlspecialchars($stk->quality_grade ?? 'Standard', ENT_QUOTES, 'UTF-8'); ?>) - Available: <?= number_format((float)$stk->quantity_remaining_kg, 2); ?> kg remaining
                        </option>
                    <?php endforeach; ?>
                </select>
            </p>

            <p>
                <label for="quantity_kg">Quantity to List (kg):*</label><br>
                <input type="number" id="quantity_kg" name="quantity_kg" step="0.01" min="1" placeholder="e.g. 500.00" value="<?= $selectedStock ? (float)$selectedStock->quantity_remaining_kg : ''; ?>" required>
            </p>

            <p>
                <label for="asking_price_per_kg">Asking Price (PHP per kg):*</label><br>
                <input type="number" id="asking_price_per_kg" name="asking_price_per_kg" step="0.01" min="1" placeholder="e.g. 55.00" required>
            </p>

            <p>
                <label><strong>Freight / Transportation Option:</strong></label><br>
                <label>
                    <input type="radio" name="is_transportation_avail" value="1" checked> Transportation is provided / arranged by seller
                </label>
                <br>
                <label>
                    <input type="radio" name="is_transportation_avail" value="0"> Buyer pickup required at farm gate
                </label>
            </p>

            <p>
                <button type="submit">Publish Listing to Marketplace</button>
            </p>
        </fieldset>
    </form>

    <hr>
    <p>
        <a href="my_listings.php">Manage My Active Listings &rarr;</a> | 
        <a href="harvest_breakdown.php">Harvest Breakdown</a> | 
        <a href="index.php">Return to Seller Dashboard</a>
    </p>

    <hr>
    <p><small>&copy; <?= date('Y'); ?> CropDirect Commercial Sales</small></p>
</body>
</html>
