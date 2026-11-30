<?php
require_once __DIR__ . '/../init.php';

use App\Models\Listing;
use App\Models\Crop;

$user = require_role(['buyer'], '../');

$cropFilter = isset($_GET['crop_id']) ? (int)$_GET['crop_id'] : 0;
$search = trim($_GET['search'] ?? '');

$query = Listing::with([
    'stock.cycle.crop',
    'stock.cycle.farmer',
    'components.stock.cycle.crop',
])
    ->where(function ($q) {
        $q->where('status', 'available')->orWhere('status', 'active');
    })
    ->where('quantity_kg', '>', 0);

if ($cropFilter > 0) {
    $query->whereHas('stock.cycle', function ($q) use ($cropFilter) {
        $q->where('crop_id', $cropFilter);
    });
}

if (!empty($search)) {
    $query->whereHas('stock.cycle.crop', function ($q) use ($search) {
        $q->where('crop_name', 'ilike', "%{$search}%");
    });
}

$listings = $query->orderBy('id', 'desc')->get();
$allCrops = Crop::orderBy('crop_name', 'asc')->get();
?>
<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <title>CropDirect - Marketplace</title>
</head>
<body>
    <h1>CropDirect Marketplace</h1>
    <?php render_nav('../'); ?>

    <h2>Browse Live Agricultural Listings</h2>
    <p>Discover farm-direct produce available for immediate negotiation and private bidding.</p>

    <form method="GET" action="marketplace.php">
        <p>
            <label for="crop_id">Filter by Crop:</label>
            <select id="crop_id" name="crop_id">
                <option value="0">-- All Crops --</option>
                <?php foreach ($allCrops as $c): ?>
                    <option value="<?= $c->id; ?>" <?= $cropFilter === $c->id ? 'selected' : ''; ?>>
                        <?= htmlspecialchars($c->crop_name, ENT_QUOTES, 'UTF-8'); ?>
                    </option>
                <?php endforeach; ?>
            </select>

            &nbsp;&nbsp;
            <label for="search">Search:</label>
            <input type="text" id="search" name="search" placeholder="e.g. Onion, Corn, Rice" value="<?= htmlspecialchars($search, ENT_QUOTES, 'UTF-8'); ?>">

            &nbsp;&nbsp;
            <button type="submit">Filter Listings</button>
            <?php if ($cropFilter > 0 || !empty($search)): ?>
                &nbsp;<a href="marketplace.php">Reset Filters</a>
            <?php endif; ?>
        </p>
    </form>

    <hr>
    <?php if ($listings->isEmpty()): ?>
        <p>No active listings found matching your search criteria.</p>
    <?php else: ?>
        <table border="1" cellpadding="6" cellspacing="0">
            <thead>
                <tr>
                    <th>Listing ID</th>
                    <th>Crop Name</th>
                    <th>Quality Grade</th>
                    <th>Farmer / Seller</th>
                    <th>Available Quantity</th>
                    <th>Asking Price / kg</th>
                    <th>Est. Total Lot Value</th>
                    <th>Transportation</th>
                    <th>Actions</th>
                </tr>
            </thead>
            <tbody>
                <?php foreach ($listings as $item): ?>
                    <?php
                        $crop = $item->stock->cycle->crop->crop_name ?? 'Agricultural Crop';
                        $farmer = $item->stock->cycle->farmer->full_name ?? 'Farmer';
                        $components = $item->components;
                        $grades = $components->isNotEmpty()
                            ? $components->map(fn($component) => $component->stock->quality_grade ?? 'Standard')->unique()->values()
                            : collect([$item->stock->quality_grade ?? 'Standard']);
                        $grade = $grades->count() > 1
                            ? 'Mixed grades'
                            : ($components->count() > 1
                                ? $grades->first() . ' · ' . $components->count() . ' batches'
                                : $grades->first());
                        $qty = (float)$item->quantity_kg;
                        $price = (float)$item->asking_price_per_kg;
                        $totalEst = $qty * $price;
                    ?>
                    <tr>
                        <td>#<?= $item->id; ?></td>
                        <td><strong><?= htmlspecialchars($crop, ENT_QUOTES, 'UTF-8'); ?></strong></td>
                        <td>
                            <?= htmlspecialchars($grade, ENT_QUOTES, 'UTF-8'); ?>
                            <?php if ($components->count() > 1): ?>
                                <br><small>
                                    <?php foreach ($components as $component): ?>
                                        <?= htmlspecialchars($component->stock->quality_grade ?? 'Standard', ENT_QUOTES, 'UTF-8'); ?>
                                        · <?= number_format((float)$component->quantity_kg, 2); ?> kg
                                        <?= $component === $components->last() ? '' : '+ '; ?>
                                    <?php endforeach; ?>
                                </small>
                            <?php endif; ?>
                        </td>
                        <td><?= htmlspecialchars($farmer, ENT_QUOTES, 'UTF-8'); ?></td>
                        <td><?= number_format($qty, 2); ?> kg</td>
                        <td>PHP <?= number_format($price, 2); ?></td>
                        <td>PHP <?= number_format($totalEst, 2); ?></td>
                        <td><?= $item->is_transportation_avail ? 'Available (Provided)' : 'Buyer Pickup'; ?></td>
                        <td>
                            <a href="listing_details.php?id=<?= $item->id; ?>">View Details</a> | 
                            <a href="place_bid.php?listing_id=<?= $item->id; ?>"><strong>Place Private Bid</strong></a>
                        </td>
                    </tr>
                <?php endforeach; ?>
            </tbody>
        </table>
    <?php endif; ?>

    <hr>
    <p><small>&copy; <?= date('Y'); ?> CropDirect Agricultural Marketplace</small></p>
</body>
</html>
