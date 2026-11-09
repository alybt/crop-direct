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

$sellableStocks = $stocks->filter(fn($s) => (float)$s->quantity_remaining_kg > 0);

$icons = [
    'leaf'  => '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M11 20A7 7 0 0 1 9.8 6.1C15.5 5 17 4.5 19 2c1 2 2 4.2 2 8 0 5.5-4.8 10-10 10Z"/><path d="M2 21c0-3 1.9-5.5 6-7"/></svg>',
    'box'   => '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 8 12 3 3 8v8l9 5 9-5z"/><path d="m3 8 9 5 9-5M12 13v8"/></svg>',
    'truck' => '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M1 6h13v10H1zM14 10h4l4 3v3h-8"/><circle cx="6" cy="18" r="2"/><circle cx="18" cy="18" r="2"/></svg>',
    'scale' => '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3v18M5 21h14M5 7h14M5 7l-3 7a3 3 0 0 0 6 0zM19 7l-3 7a3 3 0 0 0 6 0z"/></svg>',
    'layers'=> '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m12 2 10 5-10 5L2 7zM2 12l10 5 10-5M2 17l10 5 10-5"/></svg>',
];
?>
<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>CropDirect - Stockpile Inventory Management</title>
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
        html { -webkit-text-size-adjust: 100%; }

        body {
            margin: 0;
            min-height: 100vh;
            display: flex;
            flex-direction: column;
            background: var(--ivory);
            color: var(--jet);
            font-family: var(--font-body);
            font-size: 1rem;
            line-height: 1.55;
        }

        h1, h2, h3 { font-family: var(--font-head); color: var(--teal); line-height: 1.15; margin: 0; }
        a { color: var(--teal); }
        :focus-visible { outline: 3px solid var(--teal); outline-offset: 2px; border-radius: 6px; }

        /* ---------- Navbar ---------- */
        .topbar { background: var(--teal); color: var(--ivory); box-shadow: 0 2px 12px rgba(11, 60, 73, .25); }
        .topbar-inner { max-width: 1180px; margin: 0 auto; padding: .6rem 1.25rem; display: flex; align-items: center; flex-wrap: wrap; gap: .35rem 1rem; }
        .brand { order: 1; display: flex; align-items: center; gap: .5rem; font-family: var(--font-head); font-weight: 800; font-size: 1.15rem; color: var(--ivory); text-decoration: none; }
        .brand-mark { width: 30px; height: 30px; display: grid; place-items: center; background: var(--amber); border-radius: 9px; color: var(--teal); }
        .brand-mark svg { width: 18px; height: 18px; }

        /* render_nav() output is flattened into the bar: user line next to the brand, links on a compact second row */
        .nav-slot { display: contents; }
        .nav-slot hr, .nav-slot br { display: none; }
        .nav-slot > *:not(nav):not(ul):not(hr) { order: 2; margin: 0 0 0 auto; font-size: .8rem; line-height: 1.3; color: rgba(255, 244, 224, .82); }
        .nav-slot strong, .nav-slot b { color: var(--ivory); }
        .nav-slot nav, .nav-slot ul { order: 3; flex: 1 0 100%; display: flex; flex-wrap: wrap; align-items: center; gap: .15rem .25rem; margin: 0; padding: 0; list-style: none; font-size: 0; }
        .nav-slot li { display: contents; }
        .nav-slot a { display: inline-block; padding: .3rem .65rem; border-radius: 999px; color: var(--ivory); text-decoration: none; font-weight: 500; font-size: .84rem; line-height: 1.3; transition: background .15s, color .15s; }
        .nav-slot a:hover { background: var(--tangerine); color: var(--jet); }

        /* ---------- Layout ---------- */
        main { width: 100%; max-width: 1180px; margin: 0 auto; padding: 2rem 1.25rem 3rem; flex: 1; }
        .page-head { margin-bottom: 1.5rem; }
        .page-head h1 { font-size: clamp(1.8rem, 4vw, 2.6rem); font-weight: 800; letter-spacing: -.02em; }
        .page-head p { margin: .6rem 0 0; max-width: 66ch; color: var(--jet-70); }

        .section-head { display: flex; align-items: flex-end; justify-content: space-between; gap: 1rem; flex-wrap: wrap; margin: 2.25rem 0 1rem; }
        .section-head h2 { font-size: clamp(1.3rem, 3vw, 1.7rem); font-weight: 800; }
        .section-head p { margin: .3rem 0 0; color: var(--jet-70); max-width: 62ch; }

        /* ---------- Buttons ---------- */
        .btn { display: inline-flex; align-items: center; justify-content: center; gap: .5rem; min-height: 44px; padding: .6rem 1.15rem; border: 0; border-radius: 12px; font: 700 .95rem/1 var(--font-body); text-decoration: none; cursor: pointer; transition: background .15s, transform .1s; }
        .btn:active { transform: translateY(1px); }
        .btn-primary { background: var(--amber); color: var(--teal); box-shadow: 0 4px 0 rgba(11, 60, 73, .18); }
        .btn-primary:hover { background: var(--tangerine); color: var(--jet); }
        .btn-secondary { background: var(--tangerine); color: var(--jet); }
        .btn-secondary:hover { background: var(--amber); }
        .btn-ghost { background: transparent; color: var(--teal); border: 2px solid var(--teal); }
        .btn-ghost:hover { background: var(--teal); color: var(--ivory); }
        .btn-sm { min-height: 40px; padding: .5rem .9rem; font-size: .88rem; border-radius: 10px; }

        /* ---------- Summary strip ---------- */
        .summary { display: grid; grid-template-columns: repeat(4, 1fr); gap: .9rem; }
        .stat { background: var(--frozen); border-radius: var(--radius); padding: 1rem 1.1rem; display: flex; align-items: center; gap: .85rem; }
        .stat-icon { flex: none; width: 42px; height: 42px; display: grid; place-items: center; background: var(--ivory); color: var(--verdigris); border-radius: 12px; }
        .stat.main { background: var(--teal); }
        .stat.main .stat-value { color: var(--amber); }
        .stat.main .stat-label { color: rgba(255, 244, 224, .82); }
        .stat-value { font: 800 1.3rem/1.1 var(--font-head); color: var(--teal); overflow-wrap: anywhere; }
        .stat-label { font-size: .85rem; color: var(--jet-70); }

        /* ---------- Lot cards ---------- */
        .grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 1.25rem; }
        .card { background: var(--frozen); border-radius: var(--radius); box-shadow: var(--shadow); padding: 1.25rem; display: flex; flex-direction: column; gap: 1rem; border-top: 6px solid var(--verdigris); }
        .card.is-low { border-top-color: var(--tangerine); }
        .card.is-out { border-top-color: var(--teal); }

        .card-head { display: flex; justify-content: space-between; align-items: flex-start; gap: .75rem; }
        .crop-title { display: flex; align-items: center; gap: .7rem; min-width: 0; }
        .crop-icon { flex: none; width: 46px; height: 46px; display: grid; place-items: center; border-radius: 14px; background: var(--ivory); color: var(--verdigris); }
        .crop-title h3 { font-size: 1.2rem; font-weight: 800; overflow-wrap: anywhere; }
        .sub { font-size: .84rem; color: var(--jet-70); }
        .sub a { font-weight: 500; }

        .badge { display: inline-flex; align-items: center; gap: .4rem; padding: .3rem .7rem; border-radius: 999px; font-size: .78rem; font-weight: 700; background: var(--ivory); color: var(--teal); white-space: nowrap; }
        .badge::before { content: ""; width: 8px; height: 8px; border-radius: 50%; background: var(--verdigris); }
        .badge.is-low::before { background: var(--tangerine); }
        .badge.is-out::before { background: var(--teal); }

        .tag { display: inline-block; padding: .2rem .6rem; border-radius: 8px; background: var(--pink); color: var(--jet); font-size: .78rem; font-weight: 700; }

        .level { background: var(--ivory); border-radius: 12px; padding: .8rem .9rem; }
        .level-top { display: flex; justify-content: space-between; align-items: baseline; gap: .5rem; flex-wrap: wrap; }
        .level-top .num { font: 800 1.3rem/1.1 var(--font-head); color: var(--teal); }
        .level-top .pct { font-size: .82rem; color: var(--jet-70); }
        .bar { height: 10px; border-radius: 999px; background: rgba(11, 60, 73, .12); overflow: hidden; margin: .55rem 0 .4rem; }
        .bar > span { display: block; height: 100%; border-radius: 999px; background: var(--verdigris); }
        .is-low .bar > span { background: var(--tangerine); }
        .level-foot { font-size: .8rem; color: var(--jet-70); }

        .card-actions { margin-top: auto; display: flex; gap: .6rem; flex-wrap: wrap; align-items: center; }
        .done-note { font-weight: 700; color: var(--teal); font-size: .9rem; }

        /* ---------- Sale form ---------- */
        .panel { background: var(--frozen); border-radius: var(--radius); box-shadow: var(--shadow); padding: 1.5rem; }
        .sale-form { display: grid; grid-template-columns: 1fr 1fr; gap: 1rem; max-width: 760px; }
        .field { display: flex; flex-direction: column; gap: .3rem; min-width: 0; }
        .field.full { grid-column: 1 / -1; }
        .field label { font-size: .85rem; font-weight: 700; color: var(--teal); }
        .field input, .field select { width: 100%; min-height: 46px; padding: .55rem .75rem; font: 500 1rem var(--font-body); color: var(--jet); background: #fff; border: 2px solid rgba(11, 60, 73, .2); border-radius: 10px; }
        .field input:hover, .field select:hover { border-color: var(--verdigris); }
        .field input:focus, .field select:focus { outline: none; border-color: var(--teal); box-shadow: 0 0 0 3px rgba(255, 182, 39, .6); }
        .hint { font-size: .8rem; color: var(--jet-70); min-height: 1.2em; }
        .total-preview { grid-column: 1 / -1; background: var(--ivory); border-radius: 12px; padding: .75rem 1rem; display: flex; justify-content: space-between; align-items: center; gap: 1rem; flex-wrap: wrap; }
        .total-preview strong { font: 800 1.2rem var(--font-head); color: var(--teal); }
        .sale-form .btn { grid-column: 1 / -1; justify-self: start; }

        /* ---------- Empty ---------- */
        .empty { background: var(--frozen); border-radius: var(--radius); padding: 3rem 1.5rem; text-align: center; }
        .empty .stat-icon { margin: 0 auto 1rem; width: 60px; height: 60px; }
        .empty h2 { font-size: 1.5rem; margin-bottom: .5rem; }
        .empty p { margin: 0 auto 1.25rem; max-width: 44ch; color: var(--jet-70); }

        .quick-links { margin-top: 2.25rem; display: flex; flex-wrap: wrap; gap: .6rem; }

        /* ---------- Footer ---------- */
        .footer { background: var(--jet); color: rgba(255, 244, 224, .78); font-size: .9rem; }
        .footer-inner { max-width: 1180px; margin: 0 auto; padding: 1.4rem 1.25rem; display: flex; justify-content: space-between; flex-wrap: wrap; gap: .5rem 1rem; }
        .footer strong { color: var(--amber); font-family: var(--font-head); }

        /* ---------- Responsive ---------- */
        @media (max-width: 1020px) { .grid { grid-template-columns: repeat(2, minmax(0, 1fr)); } .summary { grid-template-columns: repeat(2, 1fr); } }
        @media (max-width: 680px) { .grid { grid-template-columns: 1fr; } }
        @media (max-width: 480px) {
            main { padding-top: 1.5rem; }
            .summary { gap: .6rem; }
            .stat { padding: .8rem; flex-direction: column; align-items: flex-start; gap: .5rem; }
            .panel { padding: 1.1rem; }
            .sale-form { grid-template-columns: 1fr; }
            .sale-form .btn, .card-actions .btn, .quick-links .btn, .empty .btn { width: 100%; }
        }
        @media (prefers-reduced-motion: reduce) { * { transition: none !important; } }
    </style>
</head>
<body>

<header class="topbar">
    <div class="topbar-inner">
        <a class="brand" href="index.php">
            <span class="brand-mark"><?= $icons['leaf']; ?></span>
            CropDirect
        </a>
        <div class="nav-slot">
            <?php render_nav('../'); ?>
        </div>
    </div>
</header>

<main>
    <div class="page-head">
        <h1>Stockpile inventory</h1>
        <p>See how much of each harvest is left in your warehouse. Stock goes down when a marketplace deal is fulfilled and paid, or when you record a direct sale below.</p>
    </div>

    <section class="summary" aria-label="Inventory summary">
        <div class="stat">
            <span class="stat-icon"><?= $icons['scale']; ?></span>
            <div><div class="stat-value"><?= number_format((float)$totalHarvestedAll, 2); ?> kg</div><div class="stat-label">Total harvested</div></div>
        </div>
        <div class="stat">
            <span class="stat-icon"><?= $icons['truck']; ?></span>
            <div><div class="stat-value"><?= number_format((float)$totalSoldOrAllocated, 2); ?> kg</div><div class="stat-label">Sold or dispatched</div></div>
        </div>
        <div class="stat main">
            <span class="stat-icon"><?= $icons['box']; ?></span>
            <div><div class="stat-value"><?= number_format((float)$totalRemainingAll, 2); ?> kg</div><div class="stat-label">Remaining in stockpile</div></div>
        </div>
        <div class="stat">
            <span class="stat-icon"><?= $icons['layers']; ?></span>
            <div><div class="stat-value"><?= $stocks->count(); ?></div><div class="stat-label">Stock lots</div></div>
        </div>
    </section>

    <div class="section-head">
        <div>
            <h2>Stock lots</h2>
            <p>Lots with less than 20% of the harvest left are marked low stock.</p>
        </div>
    </div>

    <?php if ($stocks->isEmpty()): ?>
        <section class="empty">
            <span class="stat-icon"><?= $icons['box']; ?></span>
            <h2>No stock lots yet</h2>
            <p>Break down a harvest to create your first stock lot.</p>
            <a class="btn btn-primary" href="harvest_breakdown.php">Go to harvest breakdown</a>
        </section>
    <?php else: ?>
        <section class="grid" aria-label="Stock lots">
            <?php foreach ($stocks as $item): ?>
                <?php
                    $cropName = $item->cycle->crop->crop_name ?? 'Crop';
                    $harvested = (float)$item->quantity_harvested_kg;
                    $remaining = (float)$item->quantity_remaining_kg;
                    $pct = $harvested > 0 ? max(0, min(100, ($remaining / $harvested) * 100)) : 0;
                    if ($remaining <= 0) { $state = 'is-out'; $label = 'Sold out'; }
                    elseif ($remaining < ($harvested * 0.2)) { $state = 'is-low'; $label = 'Low stock'; }
                    else { $state = 'is-in'; $label = 'In stock'; }
                ?>
                <article class="card <?= $state; ?>">
                    <div class="card-head">
                        <div class="crop-title">
                            <span class="crop-icon"><?= $icons['leaf']; ?></span>
                            <div>
                                <h3><?= htmlspecialchars($cropName, ENT_QUOTES, 'UTF-8'); ?></h3>
                                <span class="sub">Lot #<?= $item->id; ?> &middot; <a href="cycle_details.php?id=<?= $item->cycle_id; ?>">Cycle #<?= $item->cycle_id; ?></a></span>
                            </div>
                        </div>
                        <span class="badge <?= $state; ?>"><?= $label; ?></span>
                    </div>

                    <div><span class="tag">Grade: <?= htmlspecialchars($item->quality_grade ?? 'Standard', ENT_QUOTES, 'UTF-8'); ?></span></div>

                    <div class="level">
                        <div class="level-top">
                            <span class="num"><?= number_format($remaining, 2); ?> kg left</span>
                            <span class="pct"><?= number_format($pct, 0); ?>% of harvest</span>
                        </div>
                        <div class="bar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="<?= round($pct); ?>" aria-label="Stock remaining">
                            <span style="width: <?= round($pct, 1); ?>%"></span>
                        </div>
                        <div class="level-foot">Harvested: <?= number_format($harvested, 2); ?> kg</div>
                    </div>

                    <div class="card-actions">
                        <?php if ($remaining > 0): ?>
                            <a class="btn btn-sm btn-primary" href="post_listing.php?stock_id=<?= $item->id; ?>">Post listing</a>
                        <?php else: ?>
                            <span class="done-note">All volume dispatched</span>
                        <?php endif; ?>
                    </div>
                </article>
            <?php endforeach; ?>
        </section>
    <?php endif; ?>

    <div class="section-head">
        <div>
            <h2>Record a direct farm-gate sale</h2>
            <p>Log a local cash sale to take that quantity out of your stockpile right away.</p>
        </div>
    </div>

    <section class="panel">
        <?php if ($sellableStocks->isEmpty()): ?>
            <p style="margin:0;color:var(--jet-70);">You have no stock available to sell. Break down a harvest to add stock.</p>
        <?php else: ?>
            <form class="sale-form" method="POST" action="inventory.php">
                <input type="hidden" name="action" value="log_local_sale">

                <div class="field full">
                    <label for="stock_id">Stock lot</label>
                    <select id="stock_id" name="stock_id" required>
                        <option value="" data-remaining="0">Choose a stock lot</option>
                        <?php foreach ($sellableStocks as $s): ?>
                            <option value="<?= $s->id; ?>" data-remaining="<?= (float)$s->quantity_remaining_kg; ?>">
                                Lot #<?= $s->id; ?>: <?= htmlspecialchars($s->cycle->crop->crop_name ?? 'Crop', ENT_QUOTES, 'UTF-8'); ?> (<?= number_format((float)$s->quantity_remaining_kg, 2); ?> kg remaining)
                            </option>
                        <?php endforeach; ?>
                    </select>
                </div>

                <div class="field">
                    <label for="quantity">Quantity sold (kg)</label>
                    <input type="number" id="quantity" name="quantity" step="0.01" min="1" placeholder="e.g. 100.00" inputmode="decimal" required>
                    <span class="hint" id="qty-hint"></span>
                </div>

                <div class="field">
                    <label for="price_per_kg">Sale price (PHP per kg)</label>
                    <input type="number" id="price_per_kg" name="price_per_kg" step="0.01" min="1" placeholder="e.g. 52.00" inputmode="decimal" required>
                    <span class="hint">Price you were paid for each kilogram.</span>
                </div>

                <div class="total-preview" aria-live="polite">
                    <span>Sale total</span>
                    <strong id="sale-total">PHP 0.00</strong>
                </div>

                <button type="submit" class="btn btn-primary">Record sale and deduct stock</button>
            </form>
        <?php endif; ?>
    </section>

    <nav class="quick-links" aria-label="Related pages">
        <a class="btn btn-ghost btn-sm" href="harvest_breakdown.php">Harvest breakdown</a>
        <a class="btn btn-ghost btn-sm" href="post_listing.php">Post listing</a>
        <a class="btn btn-ghost btn-sm" href="review_bids.php">Review private bids</a>
        <a class="btn btn-ghost btn-sm" href="index.php">Back to seller dashboard</a>
    </nav>
</main>

<footer class="footer">
    <div class="footer-inner">
        <span><strong>CropDirect</strong> Inventory &amp; Stockpile</span>
        <span>&copy; <?= date('Y'); ?> CropDirect. All rights reserved.</span>
    </div>
</footer>

<script>
(function () {
    var lot = document.getElementById('stock_id');
    var qty = document.getElementById('quantity');
    var price = document.getElementById('price_per_kg');
    var hint = document.getElementById('qty-hint');
    var total = document.getElementById('sale-total');
    if (!lot || !qty || !price) return;

    function update() {
        var opt = lot.options[lot.selectedIndex];
        var max = parseFloat(opt ? opt.getAttribute('data-remaining') : 0) || 0;
        if (max > 0) {
            qty.max = max;
            hint.textContent = 'Up to ' + max.toLocaleString(undefined, {minimumFractionDigits: 2, maximumFractionDigits: 2}) + ' kg available.';
        } else {
            qty.removeAttribute('max');
            hint.textContent = '';
        }
        var t = (parseFloat(qty.value) || 0) * (parseFloat(price.value) || 0);
        total.textContent = 'PHP ' + t.toLocaleString(undefined, {minimumFractionDigits: 2, maximumFractionDigits: 2});
    }
    lot.addEventListener('change', update);
    qty.addEventListener('input', update);
    price.addEventListener('input', update);
    update();
})();
</script>
</body>
</html>