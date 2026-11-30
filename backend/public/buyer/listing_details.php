<?php
require_once __DIR__ . '/../init.php';

use App\Models\Listing;

$user = require_role(['buyer'], '../');
$listingId = isset($_GET['id']) ? (int)$_GET['id'] : 0;

$listing = Listing::with([
    'stock.cycle.crop',
    'stock.cycle.farmer',
    'components.stock.cycle.crop',
    'offers'
])->find($listingId);

if (!$listing) {
    set_flash('error', "Listing not found or has expired.");
    header("Location: marketplace.php");
    exit;
}

$cropName = $listing->stock->cycle->crop->crop_name ?? 'Agricultural Crop';
$farmer = $listing->stock->cycle->farmer;
$stock = $listing->stock;
$components = $listing->components;
$grades = $components->isNotEmpty()
    ? $components->map(fn($component) => $component->stock->quality_grade ?? 'Standard')->unique()->values()
    : collect([$stock->quality_grade ?? 'Standard']);
$gradeLabel = $grades->count() > 1
    ? 'Mixed grades'
    : ($components->count() > 1
        ? $grades->first() . ' · ' . $components->count() . ' batches'
        : $grades->first());
$qtyKg = (float)$listing->quantity_kg;
$askingPrice = (float)$listing->asking_price_per_kg;
$totalValue = $qtyKg * $askingPrice;
?>
<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <title>CropDirect - Listing #<?= $listing->id; ?> Details</title>
</head>
<body>
    <h1>Listing Details: <?= htmlspecialchars($cropName, ENT_QUOTES, 'UTF-8'); ?> (#<?= $listing->id; ?>)</h1>
    <?php render_nav('../'); ?>

    <h2>Produce & Commercial Information</h2>
    <table border="1" cellpadding="6" cellspacing="0">
        <tr>
            <td><strong>Listing ID:</strong></td>
            <td>#<?= $listing->id; ?></td>
        </tr>
        <tr>
            <td><strong>Crop Type:</strong></td>
            <td><?= htmlspecialchars($cropName, ENT_QUOTES, 'UTF-8'); ?></td>
        </tr>
        <tr>
            <td><strong>Quality Classification:</strong></td>
            <td><?= htmlspecialchars($gradeLabel, ENT_QUOTES, 'UTF-8'); ?></td>
        </tr>
        <tr>
            <td><strong>Offered Quantity:</strong></td>
            <td><?= number_format($qtyKg, 2); ?> Kilograms</td>
        </tr>
        <tr>
            <td><strong>Asking Price:</strong></td>
            <td>PHP <?= number_format($askingPrice, 2); ?> per kg</td>
        </tr>
        <tr>
            <td><strong>Estimated Total Cost:</strong></td>
            <td>PHP <?= number_format($totalValue, 2); ?></td>
        </tr>
        <tr>
            <td><strong>Transportation & Freight:</strong></td>
            <td><?= $listing->is_transportation_avail ? 'Transportation is provided by the producer/seller' : 'Buyer pickup required at farm warehouse'; ?></td>
        </tr>
        <tr>
            <td><strong>Producer / Seller:</strong></td>
            <td><?= htmlspecialchars($farmer->full_name ?? 'Farmer', ENT_QUOTES, 'UTF-8'); ?> (<?= htmlspecialchars($farmer->email ?? '', ENT_QUOTES, 'UTF-8'); ?>)</td>
        </tr>
        <tr>
            <td><strong>Harvest Cycle Start / End:</strong></td>
            <td><?= htmlspecialchars((string)($stock->cycle->date_from ?? 'N/A'), ENT_QUOTES, 'UTF-8'); ?> to <?= htmlspecialchars((string)($stock->cycle->date_to ?? 'N/A'), ENT_QUOTES, 'UTF-8'); ?></td>
        </tr>
        <tr>
            <td><strong>Listing Status:</strong></td>
            <td><?= strtoupper(htmlspecialchars($listing->status ?? 'AVAILABLE', ENT_QUOTES, 'UTF-8')); ?></td>
        </tr>
    </table>

    <?php if ($components->count() > 1): ?>
        <h3>Lot Composition</h3>
        <table border="1" cellpadding="6" cellspacing="0">
            <thead>
                <tr>
                    <th>Source Lot</th>
                    <th>Cycle</th>
                    <th>Grade</th>
                    <th>Quantity</th>
                </tr>
            </thead>
            <tbody>
                <?php foreach ($components as $component): ?>
                    <tr>
                        <td>#<?= (int)$component->stock_id; ?></td>
                        <td>#<?= (int)$component->stock->cycle_id; ?></td>
                        <td><?= htmlspecialchars($component->stock->quality_grade ?? 'Standard', ENT_QUOTES, 'UTF-8'); ?></td>
                        <td><?= number_format((float)$component->quantity_kg, 2); ?> kg</td>
                    </tr>
                <?php endforeach; ?>
            </tbody>
        </table>
    <?php endif; ?>

    <br>
    <p>
        <a href="place_bid.php?listing_id=<?= $listing->id; ?>">
            <button type="button"><strong>&rarr; Place Private Bid on This Listing</strong></button>
        </a>
    </p>

    <hr>
    <p>
        <a href="marketplace.php">&larr; Back to Marketplace</a> | 
        <a href="my_bids.php">View My Existing Bids</a>
    </p>

    <hr>
    <p><small>&copy; <?= date('Y'); ?> CropDirect Listing Directory</small></p>
</body>
</html>
