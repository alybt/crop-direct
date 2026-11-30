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
    $mangoCrop = Crop::firstOrCreate(['crop_name' => 'Mango Tree']);
    $treeCount = !empty($_POST['tree_count']) ? (int)$_POST['tree_count'] : null;
    $status = trim($_POST['status'] ?? 'active');
    $dateFrom = $_POST['date_from'] ?: date('Y-m-d');
    $dateTo = $_POST['date_to'] ?: date('Y-m-d', strtotime('+120 days'));
    $expectedYield = !empty($_POST['expected_yield_kg']) ? (float)$_POST['expected_yield_kg'] : null;

    if (!$treeCount || $treeCount < 1) {
        set_flash('error', "Please enter the number of mango trees.");
    } elseif (!$expectedYield || $expectedYield < 1) {
        set_flash('error', "Please enter the expected harvest yield in kilograms.");
    } elseif (strtotime($dateTo) < strtotime($dateFrom)) {
        set_flash('error', "End date cannot be earlier than start date.");
    } else {
        $cycle = Cycle::create([
            'crop_id' => $mangoCrop->id,
            'farmer_id' => $user->id,
            'tree_count' => $treeCount,
            'total_puhunan' => 0.00,
            'status' => $status,
            'target_profit' => 0.00,
            'date_from' => $dateFrom,
            'date_to' => $dateTo,
        ]);

        CycleCalculator::create([
            'cycle_id' => $cycle->id,
            'desired_profit' => 0.00,
            'expected_yield_kg' => $expectedYield,
            'target_selling_price_per_kg' => null,
            'projected_roi_percentage' => 0.00,
            'created_at' => now(),
        ]);

        set_flash('success', "New Mango Tree Cycle #{$cycle->id} ({$treeCount} trees, {$expectedYield} kg expected yield) created successfully!");
        header("Location: cycle_details.php?id={$cycle->id}");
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
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>CropDirect - Seller / Operator Dashboard</title>
    <link rel="preconnect" href="https://fonts.googleapis.com">
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
    <link href="https://fonts.googleapis.com/css2?family=Bricolage+Grotesque:wght@600;700;800&family=DM+Sans:wght@400;500;700&display=swap" rel="stylesheet">
    <style>
        :root {
            --ivory: #FFF4E0;
            --frozen: #CFEFE9;
            --amber: #FFB627;
            --tangerine: #FF7A3D;
            --pink: #F25C78;
            --verdigris: #1B998B;
            --teal: #0B3C49;
            --jet: #1E2A2E;
            --jet-70: rgba(30, 42, 46, .7);
            --line: rgba(11, 60, 73, .14);
            --radius: 16px;
            --shadow: 0 1px 2px rgba(11, 60, 73, .08), 0 8px 24px -12px rgba(11, 60, 73, .25);
            --font-head: "Bricolage Grotesque", "Segoe UI", system-ui, sans-serif;
            --font-body: "DM Sans", "Segoe UI", system-ui, -apple-system, sans-serif;
        }

        *, *::before, *::after { box-sizing: border-box; }

        body {
            margin: 0;
            padding: 0;
            min-height: 100vh;
            background: var(--ivory);
            color: var(--jet);
            font-family: var(--font-body);
            font-size: 1rem;
            line-height: 1.55;
        }

        /* Responsive Main Content Layout aligned with render_nav() sidebar */
        main, .main-content, .dashboard-container {
            font-family: var(--font-body);
            color: var(--jet);
            box-sizing: border-box;
        }

        h1, h2, h3, h4 {
            font-family: var(--font-head);
            color: var(--teal);
            line-height: 1.15;
            margin: 0;
        }

        a { color: var(--teal); text-decoration: none; }
        a:hover { text-decoration: underline; }

        :focus-visible {
            outline: 3px solid var(--teal);
            outline-offset: 2px;
            border-radius: 6px;
        }

        .page-head {
            margin-bottom: 1.75rem;
        }
        .page-head h1 {
            font-size: clamp(1.9rem, 4vw, 2.5rem);
            font-weight: 800;
            letter-spacing: -.02em;
            color: var(--teal);
            margin-bottom: .4rem;
        }
        .page-head p {
            margin: 0;
            color: var(--jet-70);
            font-size: 1rem;
            max-width: 60ch;
        }

        /* Summary Statistics Strip */
        .summary {
            display: grid;
            grid-template-columns: repeat(4, 1fr);
            gap: 1rem;
            margin-bottom: 2rem;
        }
        .stat {
            background: var(--frozen);
            border-radius: var(--radius);
            padding: 1rem 1.15rem;
            display: flex;
            align-items: center;
            gap: .85rem;
            box-shadow: var(--shadow);
            border-left: 5px solid var(--verdigris);
        }
        .stat-icon {
            flex: none;
            width: 42px;
            height: 42px;
            display: grid;
            place-items: center;
            background: var(--ivory);
            color: var(--verdigris);
            border-radius: 12px;
        }
        .stat-icon svg {
            width: 20px;
            height: 20px;
        }
        .stat-value {
            font: 800 1.35rem/1.1 var(--font-head);
            color: var(--teal);
        }
        .stat-label {
            font-size: .85rem;
            color: var(--jet-70);
            margin-top: .15rem;
        }

        /* Action Buttons */
        .btn {
            display: inline-flex;
            align-items: center;
            justify-content: center;
            gap: .5rem;
            min-height: 44px;
            padding: .6rem 1.25rem;
            border: 0;
            border-radius: 12px;
            font: 700 .95rem/1 var(--font-body);
            text-decoration: none;
            cursor: pointer;
            transition: background .15s, transform .1s, box-shadow .15s;
            background: var(--amber);
            color: var(--teal);
            box-shadow: 0 4px 0 rgba(11, 60, 73, .18);
        }
        .btn:hover { background: var(--tangerine); color: var(--jet); text-decoration: none; }
        .btn:active { transform: translateY(1px); }
        .btn-sm { min-height: 38px; padding: .45rem .9rem; font-size: .88rem; border-radius: 10px; }

        /* Sections & Panels */
        .section {
            margin-bottom: 2rem;
        }
        .section-header {
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 1rem;
            margin-bottom: 1rem;
        }
        .section-header h2 {
            font-size: 1.35rem;
            font-weight: 700;
        }
        .panel {
            background: var(--frozen);
            border-radius: var(--radius);
            box-shadow: var(--shadow);
            padding: 1.5rem;
            border-top: 5px solid var(--verdigris);
        }

        /* Workflow Quick Navigation */
        .quick-links-grid {
            display: grid;
            grid-template-columns: repeat(auto-fill, minmax(260px, 1fr));
            gap: 1rem;
            list-style: none;
            padding: 0;
            margin: 0;
        }
        .workflow-card {
            background: var(--ivory);
            border-radius: 12px;
            padding: 1.1rem 1.25rem;
            display: flex;
            flex-direction: column;
            gap: .35rem;
            border: 1px solid var(--line);
            transition: border-color .15s, transform .15s;
        }
        .workflow-card:hover {
            border-color: var(--verdigris);
            transform: translateY(-2px);
        }
        .workflow-card a {
            font-family: var(--font-head);
            font-weight: 700;
            font-size: 1.05rem;
            color: var(--teal);
        }
        .workflow-card p {
            margin: 0;
            font-size: .85rem;
            color: var(--jet-70);
            line-height: 1.4;
        }

        /* Form Inputs */
        .form-wrap {
            display: grid;
            grid-template-columns: 1fr 1fr;
            gap: 1rem;
        }
        .field {
            display: flex;
            flex-direction: column;
            gap: .35rem;
        }
        .field.full { grid-column: 1 / -1; }
        .field label {
            font-size: .88rem;
            font-weight: 700;
            color: var(--teal);
        }
        .field input, .field select {
            width: 100%;
            min-height: 44px;
            padding: .55rem .85rem;
            font: 500 1rem var(--font-body);
            color: var(--jet);
            background: #FFFFFF;
            border: 2px solid rgba(11, 60, 73, .2);
            border-radius: 10px;
            transition: border-color .15s, box-shadow .15s;
        }
        .field input:hover, .field select:hover { border-color: var(--verdigris); }
        .field input:focus, .field select:focus {
            outline: none;
            border-color: var(--teal);
            box-shadow: 0 0 0 3px rgba(255, 182, 39, .6);
        }
        .form-note {
            font-size: .82rem;
            color: var(--jet-70);
            font-style: italic;
        }

        /* Tables */
        .table-wrap {
            background: var(--frozen);
            border-radius: var(--radius);
            box-shadow: var(--shadow);
            overflow: hidden;
            border-top: 5px solid var(--verdigris);
        }
        table {
            width: 100%;
            border-collapse: collapse;
            font-size: .92rem;
            text-align: left;
        }
        thead {
            background: rgba(11, 60, 73, .08);
            color: var(--teal);
            font-family: var(--font-head);
            font-weight: 700;
        }
        th, td {
            padding: .85rem 1rem;
            border-bottom: 1px solid var(--line);
        }
        tbody tr:hover {
            background: rgba(255, 244, 224, .5);
        }
        tbody tr:last-child td {
            border-bottom: 0;
        }
        .badge {
            display: inline-flex;
            align-items: center;
            padding: .25rem .6rem;
            border-radius: 999px;
            font-size: .78rem;
            font-weight: 700;
            background: var(--ivory);
            color: var(--teal);
            white-space: nowrap;
        }

        /* Footer */
        .footer {
            margin-top: 2.5rem;
            padding-top: 1.25rem;
            border-top: 1px dashed var(--line);
            color: var(--jet-70);
            font-size: .88rem;
        }

        /* Responsive Breakpoints */
        @media (max-width: 980px) {
            .summary { grid-template-columns: repeat(2, 1fr); }
        }
        @media (max-width: 650px) {
            .summary { grid-template-columns: 1fr; }
            .form-wrap { grid-template-columns: 1fr; }
            .table-wrap { overflow-x: auto; }
            th, td { padding: .65rem .75rem; }
        }
    </style>
</head>
<body>
    <?php render_nav('../'); ?>

    <div class="page-head">
        <h1>Seller / Operator Dashboard</h1>
        <p>Welcome back, <strong><?= htmlspecialchars($user->full_name, ENT_QUOTES, 'UTF-8'); ?></strong>! Your growing operations, marketplace listings, and harvest stockpiles are summarized below.</p>
    </div>

    <!-- Summary Statistics Strip -->
    <section class="summary" aria-label="Farm overview summary">
        <div class="stat">
            <span class="stat-icon">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 12h18M12 3v18"/></svg>
            </span>
            <div>
                <div class="stat-value"><?= $cycles->where('status', 'active')->count(); ?> / <?= $cycles->count(); ?></div>
                <div class="stat-label">Active cycles</div>
            </div>
        </div>

        <div class="stat">
            <span class="stat-icon">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M11 20A7 7 0 0 1 9.8 6.1C15.5 5 17 4.5 19 2c1 2 2 4.2 2 8 0 5.5-4.8 10-10 10Z"/><path d="M2 21c0-3 1.9-5.5 6-7"/></svg>
            </span>
            <div>
                <div class="stat-value"><?= number_format((float)$totalHarvestedKg, 2); ?> kg</div>
                <div class="stat-label">Harvested stock</div>
            </div>
        </div>

        <div class="stat">
            <span class="stat-icon">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 8 12 3 3 8v8l9 5 9-5z"/><path d="m3 8 9 5 9-5M12 13v8"/></svg>
            </span>
            <div>
                <div class="stat-value"><?= number_format((float)$totalRemainingKg, 2); ?> kg</div>
                <div class="stat-label">Remaining stockpile</div>
            </div>
        </div>

        <div class="stat">
            <span class="stat-icon">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 7h16v10H4z"/><path d="M8 7V5h8v2"/><path d="M8 12h8"/></svg>
            </span>
            <div>
                <div class="stat-value"><?= $listings->where('status', 'available')->count(); ?></div>
                <div class="stat-label">Active listings</div>
            </div>
        </div>
    </section>

    <!-- Workflow Quick Navigation -->
    <section class="section">
        <div class="section-header">
            <h2>Seller Workflow Navigation</h2>
        </div>
        <div class="panel">
            <ul class="quick-links-grid">
                <li class="workflow-card">
                    <a href="cycles.php">Farming Cycles &amp; Planning &rarr;</a>
                    <p>Manage crop cycles, tree grove counts, timeline schedules, and financial targets.</p>
                </li>
                <li class="workflow-card">
                    <a href="log_puhunan.php">Log Puhunan (Costs) &rarr;</a>
                    <p>Record flower inducers, sprayers, bagging materials, fertilizer, labor wages, and fuel costs.</p>
                </li>
                <li class="workflow-card">
                    <a href="harvest_breakdown.php">Harvest Breakdown &rarr;</a>
                    <p>Categorize seasonal yield into graded stock lots (Class A, B, C) for sale allocation.</p>
                </li>
                <li class="workflow-card">
                    <a href="post_listing.php">Post Listing &rarr;</a>
                    <p>Publish harvested stock with live break-even calculations and logistics terms.</p>
                </li>
                <li class="workflow-card">
                    <a href="my_listings.php">My Listings &rarr;</a>
                    <p>Track active market items, edit asking rates, or pause/relist available lots.</p>
                </li>
                <li class="workflow-card">
                    <a href="review_bids.php">Review Private Bids &rarr;</a>
                    <p>Compare wholesale buyer bids against production costs to analyze true net profit.</p>
                </li>
                <li class="workflow-card">
                    <a href="inventory.php">Inventory Stockpile &rarr;</a>
                    <p>Track real-time lot balances, manage stockpile allocations, and log direct farm sales.</p>
                </li>
                <li class="workflow-card">
                    <a href="../deal.php">Deals &amp; Workspace &rarr;</a>
                    <p>Review accepted buyer agreements and manage transaction execution terms.</p>
                </li>
                <li class="workflow-card">
                    <a href="../payment.php">Payment Tracking &rarr;</a>
                    <p>Monitor buyer down payments, remaining balances, and final settlements.</p>
                </li>
                <li class="workflow-card">
                    <a href="../receipt.php">Transaction History &rarr;</a>
                    <p>Access historical sales receipts, completed order invoices, and fulfillment records.</p>
                </li>
            </ul>
        </div>
    </section>

    <!-- Start New Farming Cycle Form Panel -->
    <section class="section">
        <div class="section-header">
            <h2>Start a New Farming Cycle</h2>
            <a href="add_cycle.php" class="btn btn-sm">+ Full Add Cycle Form</a>
        </div>
        <div class="panel">
            <form method="POST" action="index.php">
                <input type="hidden" name="action" value="create_cycle">
                <div class="form-wrap">
                    <div class="field full">
                        <label>Focused Crop Target</label>
                        <input type="text" value="🥭 Mango Tree" readonly style="background-color: var(--ivory); font-weight: 700; color: var(--teal);">
                    </div>
                    <div class="field">
                        <label for="tree_count">Number of Trees in Grove:*</label>
                        <input type="number" id="tree_count" name="tree_count" min="1" step="1" placeholder="e.g. 80 trees" required>
                    </div>
                    <div class="field">
                        <label for="status">Initial Status:*</label>
                        <select id="status" name="status" required>
                            <option value="active">Active (Flowering / Fruiting in Progress)</option>
                            <option value="planned">Planned (Pre-flower Induction)</option>
                        </select>
                    </div>
                    <div class="field">
                        <label for="date_from">Cycle Start Date:*</label>
                        <input type="date" id="date_from" name="date_from" value="<?= date('Y-m-d'); ?>" required>
                    </div>
                    <div class="field">
                        <label for="date_to">Projected Harvest Date:*</label>
                        <input type="date" id="date_to" name="date_to" value="<?= date('Y-m-d', strtotime('+120 days')); ?>" required>
                    </div>
                    <div class="field full">
                        <label for="expected_yield_kg">Expected Harvest Yield (Kilograms):*</label>
                        <input type="number" id="expected_yield_kg" name="expected_yield_kg" step="0.01" min="1" placeholder="e.g. 9600.00" required>
                        <span class="form-note">Estimated total output across all quality grades (~100–150 kg per mature tree).</span>
                    </div>
                    <div class="field full">
                        <span class="form-note">Note: Operational expenses are logged separately under Log Puhunan. Desired net profit is set near harvest time or when posting a listing.</span>
                    </div>
                    <div class="field full" style="margin-top: .5rem;">
                        <button class="btn" type="submit">+ Create Mango Cycle</button>
                    </div>
                </div>
            </form>
        </div>
    </section>

    <!-- Pending Private Bids Section -->
    <section class="section">
        <div class="section-header">
            <h2>Pending Private Bids Awaiting Decision</h2>
        </div>
        <?php if ($pendingOffers->isEmpty()): ?>
            <div class="panel">
                <p style="margin: 0; color: var(--jet-70);">No pending private bids at this time.</p>
            </div>
        <?php else: ?>
            <div class="table-wrap">
                <table>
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
                                <td><strong>#<?= $po->id; ?></strong></td>
                                <td><?= htmlspecialchars($po->listing->stock->cycle->crop->crop_name ?? 'Crop', ENT_QUOTES, 'UTF-8'); ?></td>
                                <td><strong><?= htmlspecialchars($po->buyer->full_name ?? 'Bidder', ENT_QUOTES, 'UTF-8'); ?></strong></td>
                                <td><strong style="color: var(--verdigris);">PHP <?= number_format((float)$po->offered_price_per_kg, 2); ?></strong></td>
                                <td>PHP <?= number_format((float)$po->listing->asking_price_per_kg, 2); ?></td>
                                <td><?= number_format((float)$po->listing->quantity_kg, 2); ?> kg</td>
                                <td><a href="review_bids.php?listing_id=<?= $po->listing_id; ?>" style="font-weight: 700; color: var(--teal);">Review True Net Profit &rarr;</a></td>
                            </tr>
                        <?php endforeach; ?>
                    </tbody>
                </table>
            </div>
        <?php endif; ?>
    </section>

    <!-- Farming Cycles Section -->
    <section class="section">
        <div class="section-header">
            <h2>Your Farming Cycles</h2>
            <a href="cycles.php" style="font-weight: 700; color: var(--teal);">Manage All Cycles (<?= $cycles->count(); ?>) &rarr;</a>
        </div>
        <?php if ($cycles->isEmpty()): ?>
            <div class="panel">
                <p style="margin: 0; color: var(--jet-70);">No farming cycles recorded. Use the form above to start your first cycle.</p>
            </div>
        <?php else: ?>
            <div class="table-wrap">
                <table>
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
                                <td><strong>#<?= $c->id; ?></strong></td>
                                <td><a href="cycle_details.php?id=<?= $c->id; ?>" style="font-weight: 700; color: var(--teal);"><strong><?= htmlspecialchars($c->crop->crop_name ?? 'Crop', ENT_QUOTES, 'UTF-8'); ?></strong></a></td>
                                <td><?= htmlspecialchars((string)$c->date_from, ENT_QUOTES, 'UTF-8'); ?> to <?= htmlspecialchars((string)$c->date_to, ENT_QUOTES, 'UTF-8'); ?></td>
                                <td>PHP <?= number_format((float)$c->total_puhunan, 2); ?></td>
                                <td>PHP <?= number_format((float)$c->target_profit, 2); ?></td>
                                <td><strong style="color: var(--teal);">PHP <?= number_format((float)$c->expenses->sum('amount'), 2); ?></strong></td>
                                <td><span class="badge"><?= strtoupper(htmlspecialchars($c->status ?? 'ACTIVE', ENT_QUOTES, 'UTF-8')); ?></span></td>
                                <td>
                                    <a href="cycle_details.php?id=<?= $c->id; ?>" style="color: var(--teal); font-weight:600;">Details</a> &bull;
                                    <a href="log_puhunan.php?cycle_id=<?= $c->id; ?>" style="color: var(--teal); font-weight:600;">Log Costs</a> &bull;
                                    <a href="harvest_breakdown.php?cycle_id=<?= $c->id; ?>" style="color: var(--teal); font-weight:600;">Harvest Lot</a>
                                </td>
                            </tr>
                        <?php endforeach; ?>
                    </tbody>
                </table>
            </div>
        <?php endif; ?>
    </section>

    <footer class="site-footer">
        <p>&copy; <?= date('Y'); ?> CropDirect Producer Hub. All rights reserved.</p>
    </footer>
    </main></div>
</body>
</html>
