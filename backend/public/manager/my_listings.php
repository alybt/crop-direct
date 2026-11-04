<?php
require_once __DIR__ . '/../init.php';

use App\Models\Listing;

$user = require_role(['manager'], '../');

// Handle Edit / Relist Action
if (($_SERVER['REQUEST_METHOD'] ?? 'GET') === 'POST' && isset($_POST['action'])) {
    $listingId = (int)($_POST['listing_id'] ?? 0);
    $listing = Listing::where('id', $listingId)->whereHas('stock.cycle', function ($q) use ($user) {
        $q->where('farmer_id', $user->id);
    })->first();

    if ($listing) {
        if ($_POST['action'] === 'update_listing') {
            $newPrice = (float)($_POST['asking_price_per_kg'] ?? 0);
            $newQty = (float)($_POST['quantity_kg'] ?? 0);
            $newStatus = trim($_POST['status'] ?? 'available');

            if ($newPrice > 0 && $newQty > 0) {
                $listing->asking_price_per_kg = $newPrice;
                $listing->quantity_kg = $newQty;
                $listing->status = $newStatus;
                $listing->save();
                set_flash('success', "Listing #{$listing->id} updated successfully!");
            } else {
                set_flash('error', "Invalid price or quantity specified.");
            }
        } elseif ($_POST['action'] === 'toggle_status') {
            $currentStatus = $listing->status;
            $listing->status = ($currentStatus === 'available' || $currentStatus === 'active') ? 'paused' : 'available';
            $listing->save();
            set_flash('success', "Listing #{$listing->id} status changed to {$listing->status}.");
        }
    } else {
        set_flash('error', "Listing not found or unauthorized.");
    }
    header("Location: my_listings.php");
    exit;
}

$listings = Listing::whereHas('stock.cycle', function ($q) use ($user) {
        $q->where('farmer_id', $user->id);
    })
    ->with([
        'stock.cycle.crop',
        'offers'
    ])
    ->orderBy('id', 'desc')
    ->get();
?>
<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <title>CropDirect - My Listings Management</title>
</head>
<body>
    <h1>My Marketplace Listings</h1>
    <?php render_nav('../'); ?>

    <h2>Manage, Edit, and Relist Your Produce</h2>
    <p>Monitor your active marketplace offerings, adjust asking rates based on market demand, or relist items.</p>

    <p><a href="post_listing.php"><strong>+ Create New Produce Listing</strong></a></p>

    <?php if ($listings->isEmpty()): ?>
        <p>You have not published any listings yet. <a href="post_listing.php">Post a listing from your harvest stock</a>.</p>
    <?php else: ?>
        <table border="1" cellpadding="6" cellspacing="0">
            <thead>
                <tr>
                    <th>Listing ID</th>
                    <th>Crop</th>
                    <th>Grade</th>
                    <th>Offered Qty (kg)</th>
                    <th>Asking Rate / kg</th>
                    <th>Total Lot Value</th>
                    <th>Private Bids</th>
                    <th>Status</th>
                    <th>Actions</th>
                </tr>
            </thead>
            <tbody>
                <?php foreach ($listings as $item): ?>
                    <?php
                        $cropName = $item->stock->cycle->crop->crop_name ?? 'Crop';
                        $grade = $item->stock->quality_grade ?? 'Standard';
                        $qty = (float)$item->quantity_kg;
                        $price = (float)$item->asking_price_per_kg;
                        $tot = $qty * $price;
                        $bidCount = $item->offers->count();
                    ?>
                    <tr>
                        <td>#<?= $item->id; ?></td>
                        <td><strong><?= htmlspecialchars($cropName, ENT_QUOTES, 'UTF-8'); ?></strong></td>
                        <td><?= htmlspecialchars($grade, ENT_QUOTES, 'UTF-8'); ?></td>
                        <td><?= number_format($qty, 2); ?></td>
                        <td>PHP <?= number_format($price, 2); ?></td>
                        <td>PHP <?= number_format($tot, 2); ?></td>
                        <td>
                            <a href="review_bids.php?listing_id=<?= $item->id; ?>">
                                <strong><?= $bidCount; ?> Bid(s) Received</strong>
                            </a>
                        </td>
                        <td><strong><?= strtoupper(htmlspecialchars($item->status ?? 'AVAILABLE', ENT_QUOTES, 'UTF-8')); ?></strong></td>
                        <td>
                            <form method="POST" action="my_listings.php">
                                <input type="hidden" name="action" value="toggle_status">
                                <input type="hidden" name="listing_id" value="<?= $item->id; ?>">
                                <button type="submit">
                                    <?= ($item->status === 'available' || $item->status === 'active') ? 'Pause' : 'Relist / Activate'; ?>
                                </button>
                            </form>
                        </td>
                    </tr>
                    <tr>
                        <td colspan="9">
                            <form method="POST" action="my_listings.php">
                                <input type="hidden" name="action" value="update_listing">
                                <input type="hidden" name="listing_id" value="<?= $item->id; ?>">
                                <small>Edit Price / Qty / Status:</small>
                                <label>Price/kg: <input type="number" name="asking_price_per_kg" step="0.01" min="1" value="<?= $price; ?>" size="8" required></label>
                                &nbsp;
                                <label>Quantity (kg): <input type="number" name="quantity_kg" step="0.01" min="1" value="<?= $qty; ?>" size="8" required></label>
                                &nbsp;
                                <label>Status:
                                    <select name="status">
                                        <option value="available" <?= $item->status === 'available' ? 'selected' : ''; ?>>Available</option>
                                        <option value="paused" <?= $item->status === 'paused' ? 'selected' : ''; ?>>Paused</option>
                                        <option value="completed" <?= $item->status === 'completed' ? 'selected' : ''; ?>>Completed</option>
                                    </select>
                                </label>
                                &nbsp;
                                <button type="submit">Save Changes</button>
                            </form>
                        </td>
                    </tr>
                <?php endforeach; ?>
            </tbody>
        </table>
    <?php endif; ?>

    <hr>
    <p>
        <a href="review_bids.php">Review Private Bids with Net Profit &rarr;</a> | 
        <a href="inventory.php">Inventory Stockpile</a> | 
        <a href="index.php">Return to Seller Dashboard</a>
    </p>

    <hr>
    <p><small>&copy; <?= date('Y'); ?> CropDirect Listing Management</small></p>
</body>
</html>
