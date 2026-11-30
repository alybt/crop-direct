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
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>CropDirect - Seasonal Harvest Breakdown</title>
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
        .checkbox-label {
            display: flex;
            align-items: center;
            gap: 10px;
            cursor: pointer;
            font-size: 0.9rem;
            color: #0B3C49;
            user-select: none;
        }
        .checkbox-label input[type="checkbox"] {
            width: 18px;
            height: 18px;
            accent-color: #1B998B;
            cursor: pointer;
        }
        .badge-grade {
            background-color: #0B3C49;
            color: #FFFFFF;
        }
        .badge-grade-a { background-color: #1B998B; color: #FFFFFF; }
        .badge-grade-b { background-color: #FFB627; color: #1E2A2E; }
        .badge-grade-c { background-color: #FF7A3D; color: #FFFFFF; }
        .badge-grade-org { background-color: #0B3C49; color: #FFFFFF; }
    </style>
</head>
<body>
    <?php render_nav('../'); ?>

    <div class="dashboard-header">
        <h1>Seasonal Harvest Breakdown</h1>
        <p class="subtitle">Categorize your seasonal farm yield into distinct graded stock lots (Class A, B, C) for inventory allocation and marketplace listing.</p>
    </div>

    <!-- Page Quick Links -->
    <div class="page-navigation-bar">
        <a href="index.php" class="btn-sm secondary">&larr; Back to Seller Dashboard</a>
        <a href="cycles.php" class="btn-sm">View Farming Cycles</a>
        <a href="log_puhunan.php" class="btn-sm">Log Costs (Puhunan)</a>
        <a href="post_listing.php" class="btn-primary-sm">Post Marketplace Listing &rarr;</a>
        <a href="inventory.php" class="btn-sm">Inventory Stockpile</a>
    </div>

    <!-- New Harvest Lot Breakdown Form Card -->
    <div class="card">
        <h3>New Harvest Lot Breakdown</h3>
        <form method="POST" action="harvest_breakdown.php">
            <input type="hidden" name="action" value="create_stock_lot">

            <div class="form-grid">
                <div class="form-group" style="grid-column: 1 / -1;">
                    <label for="cycle_id">Source Farming Cycle:*</label>
                    <select id="cycle_id" name="cycle_id" class="form-control" required>
                        <option value="">-- Select Cycle --</option>
                        <?php foreach ($cycles as $c): ?>
                            <option value="<?= $c->id; ?>" <?= ($cycleIdFilter === $c->id) ? 'selected' : ''; ?>>
                                Cycle #<?= $c->id; ?>: <?= htmlspecialchars($c->crop->crop_name ?? 'Mango Tree', ENT_QUOTES, 'UTF-8'); ?>
                                (<?= $c->tree_count ? $c->tree_count . ' trees, ' : ''; ?><?= htmlspecialchars((string)$c->date_from, ENT_QUOTES, 'UTF-8'); ?> to <?= htmlspecialchars((string)$c->date_to, ENT_QUOTES, 'UTF-8'); ?>) - <?= strtoupper($c->status ?? 'ACTIVE'); ?>
                            </option>
                        <?php endforeach; ?>
                    </select>
                </div>

                <div class="form-group">
                    <label for="quality_grade">Quality Lot Grade:*</label>
                    <select id="quality_grade" name="quality_grade" class="form-control" required>
                        <option value="Class A">Class A - Premium / Export Quality (Large/Medium, blemish-free table fruit)</option>
                        <option value="Class B">Class B - Standard Commercial / Supermarket Grade (Good commercial table fruit)</option>
                        <option value="Class C">Class C - Processing / Industrial Grade (Dried mango, purée, juice)</option>
                        <option value="Organic Certified">Organic Certified Grade</option>
                    </select>
                </div>

                <div class="form-group">
                    <label for="quantity_harvested_kg">Lot Harvest Volume (in Kilograms):*</label>
                    <input type="number" id="quantity_harvested_kg" name="quantity_harvested_kg" class="form-control" step="0.01" min="1" placeholder="e.g. 1500.00" required>
                </div>
            </div>

            <div class="form-group" style="margin-top: 6px;">
                <label class="checkbox-label">
                    <input type="checkbox" name="mark_cycle_harvested" value="1" checked>
                    <span>Mark this farming cycle status as <strong>Harvested</strong></span>
                </label>
            </div>

            <div style="margin-top: 16px;">
                <button type="submit" class="btn-primary" style="padding: 10px 24px;">Create Graded Stock Lot</button>
            </div>
        </form>
    </div>

    <!-- Current Stock Lots Table Card -->
    <div class="card">
        <h3>Current Stock Lots</h3>

        <?php if ($stockLots->isEmpty()): ?>
            <p style="color: rgba(30, 42, 46, 0.7); text-align: center; padding: 20px 0;">No harvest breakdown lots recorded yet. Use the form above to break down your harvest.</p>
        <?php else: ?>
            <div class="table-responsive">
                <table class="data-table">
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
                                $grade = $lot->quality_grade ?? 'Standard';

                                $badgeClass = 'badge-grade';
                                if (str_contains($grade, 'Class A')) $badgeClass = 'badge-grade-a';
                                elseif (str_contains($grade, 'Class B')) $badgeClass = 'badge-grade-b';
                                elseif (str_contains($grade, 'Class C')) $badgeClass = 'badge-grade-c';
                                elseif (str_contains($grade, 'Organic')) $badgeClass = 'badge-grade-org';
                            ?>
                            <tr>
                                <td><strong>#<?= $lot->id; ?></strong></td>
                                <td>
                                    <a href="cycle_details.php?id=<?= $lot->cycle_id; ?>" style="color: #0B3C49; text-decoration: underline;">
                                        Cycle #<?= $lot->cycle_id; ?>
                                    </a>
                                </td>
                                <td><strong><?= htmlspecialchars($cName, ENT_QUOTES, 'UTF-8'); ?></strong></td>
                                <td><span class="badge <?= $badgeClass; ?>"><?= htmlspecialchars($grade, ENT_QUOTES, 'UTF-8'); ?></span></td>
                                <td><?= number_format($harvested, 2); ?> kg</td>
                                <td><strong style="color: #0B3C49;"><?= number_format($remaining, 2); ?> kg</strong></td>
                                <td><span class="badge" style="background-color: #0B3C49;"><?= $listingsCount; ?> listing(s)</span></td>
                                <td>
                                    <?php if ($remaining > 0): ?>
                                        <a href="post_listing.php?stock_id=<?= $lot->id; ?>&cycle_id=<?= $lot->cycle_id; ?>" class="btn-action">Post Marketplace Listing &rarr;</a>
                                    <?php else: ?>
                                        <span class="badge" style="background-color: rgba(30,42,46,0.3); color:#1E2A2E;">Sold Out</span>
                                    <?php endif; ?>
                                    <a href="inventory.php" class="btn-text" style="margin-left: 6px;">Inventory</a>
                                </td>
                            </tr>
                        <?php endforeach; ?>
                    </tbody>
                </table>
            </div>
        <?php endif; ?>
    </div>

    <div style="margin-top: 24px; margin-bottom: 24px; display: flex; gap: 16px; align-items: center;">
        <a href="post_listing.php" class="btn-primary-sm">Next: Post Listing from Stock &rarr;</a>
        <a href="inventory.php" class="btn-sm">View Stockpile Inventory</a>
        <a href="index.php" class="btn-text">Return to Seller Dashboard</a>
    </div>

    <footer class="site-footer">
        <p><small>&copy; <?= date('Y'); ?> CropDirect Harvest Management</small></p>
    </footer>
    </main></div>
</body>
</html>
