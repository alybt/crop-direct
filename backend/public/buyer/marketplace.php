<?php
require_once __DIR__ . '/../init.php';

use App\Models\Listing;

$user = require_role(['buyer'], '../');

$query = Listing::with([
    'stock.cycle.crop',
    'stock.cycle.farmer',
    'components.stock.cycle.crop',
])
    ->where(function ($q) {
        $q->where('status', 'available')->orWhere('status', 'active');
    })
    ->where('quantity_kg', '>', 0);

$minimumKg = max(0, (float)($_GET['minimum_kg'] ?? 0));
$maximumBudget = max(0, (float)($_GET['maximum_budget'] ?? 0));
$variety = trim($_GET['variety'] ?? '');
$qualityGrade = trim($_GET['quality_grade'] ?? '');
$transport = trim($_GET['transport'] ?? 'all');
$qualityGradeLabel = static function ($value): string {
    $rawGrade = trim((string)$value);
    $grade = strtolower($rawGrade);
    if ($grade === 'good' || $grade === 'class a') {
        return 'Good · Grade 1';
    }
    if ($grade === 'lo' || $grade === 'class b') {
        return 'LO · Grade 2';
    }
    if ($grade === 'disregard' || $grade === 'class c') {
        return 'Disregard · Grade 3';
    }
    return $rawGrade !== '' ? $rawGrade : 'Ungraded';
};

$listings = $query->orderBy('id', 'desc')->get();
$varieties = $listings
    ->map(fn($listing) => $listing->stock->cycle->crop->crop_name ?? '')
    ->filter(fn($cropName) => trim($cropName) !== '')
    ->unique()
    ->sort()
    ->values();
$qualityGrades = $listings
    ->flatMap(function ($listing) {
        return $listing->components->isNotEmpty()
            ? $listing->components->map(fn($component) => $component->stock->quality_grade ?? null)
            : collect([$listing->stock->quality_grade ?? null]);
    })
    ->map($qualityGradeLabel)
    ->unique()
    ->sort()
    ->values();

$listings = $listings->filter(function ($listing) use ($minimumKg, $maximumBudget, $variety, $qualityGrade, $transport, $qualityGradeLabel) {
    $qty = (float)$listing->quantity_kg;
    $price = (float)$listing->asking_price_per_kg;
    $cropName = trim($listing->stock->cycle->crop->crop_name ?? '');

    if ($minimumKg > 0 && $qty < $minimumKg) {
        return false;
    }
    if ($maximumBudget > 0 && $price > $maximumBudget) {
        return false;
    }
    if ($variety !== '' && $cropName !== $variety) {
        return false;
    }
    if ($qualityGrade !== '') {
        $listingGrades = $listing->components->isNotEmpty()
            ? $listing->components->map(fn($component) => $component->stock->quality_grade ?? null)
            : collect([$listing->stock->quality_grade ?? null]);
        if (!$listingGrades->contains(fn($grade) => $qualityGradeLabel($grade) === $qualityGrade)) {
            return false;
        }
    }
    if ($transport === 'transport' && !$listing->is_transportation_avail) {
        return false;
    }
    if ($transport === 'pickup' && $listing->is_transportation_avail) {
        return false;
    }
    return true;
});
?>
<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <title>CropDirect - Marketplace</title>
    <style>
        .marketplace-filter-card {
            border: 1px solid #e2e8f0;
            border-radius: 20px;
            background: #fff;
            padding: 16px 20px;
        }
        .marketplace-filters {
            display: grid;
            grid-template-columns: minmax(180px, 1.4fr) repeat(3, minmax(130px, .9fr)) minmax(160px, 1.1fr) auto;
            align-items: end;
            gap: 16px;
        }
        .marketplace-filter-field label {
            display: block;
            margin-bottom: 7px;
            color: #475569;
            font-size: 13px;
        }
        .marketplace-filter-field input,
        .marketplace-filter-field select {
            box-sizing: border-box;
            width: 100%;
            height: 50px;
            border: 1px solid #e2e8f0;
            border-radius: 15px;
            background: #fafafa;
            padding: 0 14px;
            color: #0f172a;
            font: inherit;
        }
        #minimum_kg {
            -moz-appearance: textfield;
            appearance: textfield;
        }
        #minimum_kg::-webkit-inner-spin-button,
        #minimum_kg::-webkit-outer-spin-button {
            -webkit-appearance: none;
            margin: 0;
        }
        .marketplace-budget {
            position: relative;
        }
        .marketplace-budget input {
            padding: 0 44px 0 32px;
        }
        .marketplace-budget-prefix,
        .marketplace-budget-suffix {
            position: absolute;
            top: 50%;
            color: #94a3b8;
            font-size: 13px;
            transform: translateY(-50%);
            pointer-events: none;
        }
        .marketplace-budget-prefix { left: 13px; }
        .marketplace-budget-suffix { right: 13px; }
        .marketplace-clear {
            height: 50px;
            padding: 0 8px;
            border: 0;
            background: transparent;
            color: #475569;
            cursor: pointer;
            font: inherit;
        }
        .marketplace-clear:hover { color: #0f172a; }
        @media (max-width: 1000px) {
            .marketplace-filters { grid-template-columns: repeat(3, minmax(0, 1fr)); }
        }
        @media (max-width: 600px) {
            .marketplace-filters { grid-template-columns: repeat(2, minmax(0, 1fr)); }
            .marketplace-clear { justify-self: start; }
        }
    </style>
</head>
<body>
    <h1>CropDirect Marketplace</h1>
    <?php render_nav('../'); ?>

    <h2>Browse Live Agricultural Listings</h2>
    <p>Discover farm-direct produce available for immediate negotiation and private bidding.</p>

    <form method="GET" action="marketplace.php" class="marketplace-filter-card">
        <div class="marketplace-filters">
            <div class="marketplace-filter-field">
                <label for="variety">Variety</label>
                <select id="variety" name="variety">
                    <option value="">All varieties</option>
                    <?php foreach ($varieties as $cropName): ?>
                        <option value="<?= htmlspecialchars($cropName, ENT_QUOTES, 'UTF-8'); ?>" <?= $variety === $cropName ? 'selected' : ''; ?>>
                            <?= htmlspecialchars($cropName, ENT_QUOTES, 'UTF-8'); ?>
                        </option>
                    <?php endforeach; ?>
                </select>
            </div>
            <div class="marketplace-filter-field">
                <label for="minimum_kg">Minimum kg</label>
                <input type="number" id="minimum_kg" name="minimum_kg" min="0" step="0.01"
                       placeholder="Optional" value="<?= $minimumKg > 0 ? htmlspecialchars((string)$minimumKg, ENT_QUOTES, 'UTF-8') : ''; ?>">
            </div>
            <div class="marketplace-filter-field">
                <label for="maximum_budget">Maximum price</label>
                <div class="marketplace-budget">
                    <span class="marketplace-budget-prefix">₱</span>
                    <input type="number" id="maximum_budget" name="maximum_budget" min="0" step="0.01"
                           placeholder="Any" value="<?= $maximumBudget > 0 ? htmlspecialchars((string)$maximumBudget, ENT_QUOTES, 'UTF-8') : ''; ?>">
                    <span class="marketplace-budget-suffix">/kg</span>
                </div>
            </div>
            <div class="marketplace-filter-field">
                <label for="quality_grade">Quality grade</label>
                <select id="quality_grade" name="quality_grade">
                    <option value="">All grades</option>
                    <?php foreach ($qualityGrades as $grade): ?>
                        <option value="<?= htmlspecialchars($grade, ENT_QUOTES, 'UTF-8'); ?>" <?= $qualityGrade === $grade ? 'selected' : ''; ?>>
                            <?= htmlspecialchars($grade, ENT_QUOTES, 'UTF-8'); ?>
                        </option>
                    <?php endforeach; ?>
                </select>
            </div>
            <div class="marketplace-filter-field">
                <label for="transport">Logistics</label>
                <select id="transport" name="transport">
                    <option value="all" <?= $transport === 'all' ? 'selected' : ''; ?>>Any listing</option>
                    <option value="transport" <?= $transport === 'transport' ? 'selected' : ''; ?>>Transport only</option>
                    <option value="pickup" <?= $transport === 'pickup' ? 'selected' : ''; ?>>Pickup only</option>
                </select>
            </div>
            <a class="marketplace-clear" href="marketplace.php">Clear</a>
        </div>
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
