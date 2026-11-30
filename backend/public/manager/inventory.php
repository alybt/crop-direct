<?php
require_once __DIR__ . '/../init.php';

use App\Models\Stock;
use App\Models\LocalBuy;

$user = require_role(['manager'], '../');

/* ------------------------------------------------------------------
 * POST: log a local (farm-gate) sale and reduce the stockpile
 * ------------------------------------------------------------------ */
if (($_SERVER['REQUEST_METHOD'] ?? 'GET') === 'POST' && ($_POST['action'] ?? '') === 'log_local_sale') {
    $stockId   = (int)($_POST['stock_id'] ?? 0);
    $soldQty   = (float)($_POST['quantity'] ?? 0);
    $soldPrice = (float)($_POST['price_per_kg'] ?? 0);

    // Only the owner (farmer) of the stock's cycle may change it.
    $stock = Stock::where('id', $stockId)
        ->whereHas('cycle', function ($q) use ($user) {
            $q->where('farmer_id', $user->id);
        })
        ->with('cycle.crop')
        ->first();

    if (!$stock) {
        set_flash('error', 'Invalid stock selected.');
    } elseif ($soldQty <= 0 || $soldQty > (float)$stock->quantity_remaining_kg) {
        set_flash('error', 'Sold quantity must be greater than 0 and cannot exceed the current stockpile balance (' . number_format((float)$stock->quantity_remaining_kg, 2) . ' kg).');
    } elseif ($soldPrice <= 0) {
        set_flash('error', 'Please enter a valid price per kg.');
    } else {
        LocalBuy::create([
            'stock_id'     => $stock->id,
            'quantity'     => $soldQty,
            'price_per_kg' => $soldPrice,
        ]);

        $stock->quantity_remaining_kg = max(0, (float)$stock->quantity_remaining_kg - $soldQty);
        $stock->save();

        $cName = $stock->cycle->crop->crop_name ?? 'Produce';
        set_flash('success', 'Sale of ' . number_format($soldQty, 2) . " kg {$cName} recorded. Stockpile reduced accordingly!");
    }

    header('Location: inventory.php');
    exit;
}

/* ------------------------------------------------------------------
 * Data
 * ------------------------------------------------------------------ */
$stocks = Stock::whereHas('cycle', function ($q) use ($user) {
        $q->where('farmer_id', $user->id);
    })
    ->with(['cycle.crop', 'listings.components', 'listingComponents.listing'])
    ->orderBy('id', 'desc')
    ->get();

$totalHarvestedAll    = (float)$stocks->sum('quantity_harvested_kg');
$totalRemainingAll    = (float)$stocks->sum('quantity_remaining_kg');
$totalSoldOrAllocated = max(0, $totalHarvestedAll - $totalRemainingAll);

$sellableStocks = $stocks->filter(fn($s) => (float)$s->quantity_remaining_kg > 0);

// Prefixed so it can never collide with helpers defined in init.php or the framework.
function inv_e($v): string {
    return htmlspecialchars((string)$v, ENT_QUOTES, 'UTF-8');
}

$icons = [
    'leaf'   => '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M11 20A7 7 0 0 1 9.8 6.1C15.5 5 17 4.5 19 2c1 2 2 4.2 2 8 0 5.5-4.8 10-10 10Z"/><path d="M2 21c0-3 1.9-5.5 6-7"/></svg>',
    'box'    => '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 8 12 3 3 8v8l9 5 9-5z"/><path d="m3 8 9 5 9-5M12 13v8"/></svg>',
    'truck'  => '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M1 6h13v10H1zM14 10h4l4 3v3h-8"/><circle cx="6" cy="18" r="2"/><circle cx="18" cy="18" r="2"/></svg>',
    'scale'  => '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3v18M5 21h14M5 7h14M5 7l-3 7a3 3 0 0 0 6 0zM19 7l-3 7a3 3 0 0 0 6 0z"/></svg>',
    'layers' => '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m12 2 10 5-10 5L2 7zM2 12l10 5 10-5M2 17l10 5 10-5"/></svg>',
];
?>
<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>CropDirect - Stockpile Inventory</title>
    <link rel="preconnect" href="https://fonts.googleapis.com">
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
    <link href="https://fonts.googleapis.com/css2?family=Bricolage+Grotesque:wght@600;700;800&family=DM+Sans:wght@400;500;700&display=swap" rel="stylesheet">
    <style>
        /* Same top action bar used on my_listings.php / cycle_details.php */
        .page-navigation-bar {
            display: flex;
            gap: 10px;
            align-items: center;
            flex-wrap: wrap;
            margin-bottom: 24px;
        }

        /* Everything below is scoped to .inv and uses an inv- prefix, so it
           cannot clash with the global stylesheet that render_nav() loads. */
        .inv {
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
            font-family: var(--font-body);
            color: var(--jet);
            min-width: 0;
        }
        .inv *, .inv *::before, .inv *::after { box-sizing: border-box; }
        .inv h2, .inv h3 { font-family: var(--font-head); color: var(--teal); line-height: 1.15; margin: 0; }
        .inv :focus-visible { outline: 3px solid var(--teal); outline-offset: 2px; border-radius: 6px; }

        /* Buttons */
        .inv-btn {
            display: inline-flex; align-items: center; justify-content: center; gap: .5rem;
            min-height: 44px; padding: .6rem 1.15rem;
            border: 0; border-radius: 12px;
            font: 700 .95rem/1 var(--font-body);
            text-decoration: none; cursor: pointer;
            transition: background .15s, transform .1s;
        }
        .inv-btn:active { transform: translateY(1px); }
        .inv-btn-primary { background: var(--amber); color: var(--teal); box-shadow: 0 4px 0 rgba(11, 60, 73, .18); }
        .inv-btn-ghost { background: transparent; color: var(--teal); border: 2px solid var(--teal); }
        .inv-btn-sm { min-height: 40px; padding: .5rem .9rem; font-size: .88rem; border-radius: 10px; }
        @media (hover: hover) {
            .inv-btn-primary:hover { background: var(--tangerine); color: var(--jet); }
            .inv-btn-ghost:hover { background: var(--teal); color: var(--ivory); }
        }

        /* Section heads */
        .inv-section-head { margin: 2rem 0 1rem; }
        .inv-section-head h2 { font-size: clamp(1.3rem, 3vw, 1.6rem); font-weight: 800; }
        .inv-section-head p { margin: .3rem 0 0; color: var(--jet-70); max-width: 62ch; }

        /* Summary */
        .inv-summary { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: .9rem; margin-bottom: 1.75rem; }
        .inv-stat {
            background: var(--frozen); border-radius: var(--radius);
            padding: 1rem 1.1rem; display: flex; align-items: center; gap: .85rem; min-width: 0;
        }
        .inv-stat-icon {
            flex: none; width: 42px; height: 42px; display: grid; place-items: center;
            background: var(--ivory); color: var(--verdigris); border-radius: 12px;
        }
        .inv-stat.main { background: var(--teal); }
        .inv-stat.main .inv-stat-value { color: var(--amber); }
        .inv-stat.main .inv-stat-label { color: rgba(255, 244, 224, .82); }
        .inv-stat-value { font: 800 1.35rem/1.1 var(--font-head); color: var(--teal); overflow-wrap: anywhere; }
        .inv-stat-label { font-size: .85rem; color: var(--jet-70); }

        /* Lot cards */
        .inv-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 1.25rem; }
        .inv-card {
            background: var(--frozen); border-radius: var(--radius); box-shadow: var(--shadow);
            padding: 1.25rem; display: flex; flex-direction: column; gap: 1rem;
            border-top: 6px solid var(--verdigris); min-width: 0; margin: 0;
        }
        .inv-card.is-low { border-top-color: var(--tangerine); }
        .inv-card.is-out { border-top-color: var(--teal); }

        .inv-card-head { display: flex; justify-content: space-between; align-items: flex-start; gap: .75rem; }
        .inv-crop { display: flex; align-items: center; gap: .7rem; min-width: 0; }
        .inv-crop-icon {
            flex: none; width: 46px; height: 46px; display: grid; place-items: center;
            border-radius: 14px; background: var(--ivory); color: var(--verdigris);
        }
        .inv-crop h3 { font-size: 1.3rem; overflow-wrap: anywhere; }
        .inv-sub { font-size: .82rem; color: var(--jet-70); }
        .inv-sub a { color: var(--teal); font-weight: 500; }

        .inv-badge {
            display: inline-flex; align-items: center; gap: .4rem;
            padding: .3rem .7rem; border-radius: 999px;
            font-size: .78rem; font-weight: 700;
            background: var(--ivory); color: var(--teal); white-space: nowrap;
        }
        .inv-badge::before { content: ""; width: 8px; height: 8px; border-radius: 50%; background: var(--verdigris); }
        .inv-badge.is-low::before { background: var(--tangerine); }
        .inv-badge.is-out::before { background: var(--teal); }

        .inv-tag {
            display: inline-block; padding: .2rem .6rem; border-radius: 8px;
            background: var(--pink); color: var(--jet); font-size: .78rem; font-weight: 700;
        }

        .inv-level { background: var(--ivory); border-radius: 12px; padding: .8rem .9rem; }
        .inv-level-top { display: flex; justify-content: space-between; align-items: baseline; gap: .5rem; flex-wrap: wrap; }
        .inv-level-num { font: 800 1.25rem/1.1 var(--font-head); color: var(--teal); }
        .inv-level-pct { font-size: .82rem; color: var(--jet-70); }
        .inv-bar { height: 10px; border-radius: 999px; background: rgba(11, 60, 73, .12); overflow: hidden; margin: .55rem 0 .4rem; }
        .inv-bar > span { display: block; height: 100%; border-radius: 999px; background: var(--verdigris); }
        .inv-card.is-low .inv-bar > span { background: var(--tangerine); }
        .inv-level-foot { font-size: .8rem; color: var(--jet-70); }

        .inv-actions { margin-top: auto; display: flex; gap: .6rem; flex-wrap: wrap; align-items: center; }
        .inv-done { font-weight: 700; color: var(--teal); font-size: .9rem; }

        /* Sale form */
        .inv-panel { background: var(--frozen); border-radius: var(--radius); box-shadow: var(--shadow); padding: 1.5rem; }
        .inv-form { display: grid; grid-template-columns: 1fr 1fr; gap: 1rem; max-width: 760px; margin: 0; }
        .inv-field { display: flex; flex-direction: column; gap: .3rem; min-width: 0; }
        .inv-field.full { grid-column: 1 / -1; }
        .inv-field label { font-size: .85rem; font-weight: 700; color: var(--teal); margin: 0; }
        .inv-field input, .inv-field select {
            width: 100%; min-height: 46px; padding: .55rem .75rem; margin: 0;
            font: 500 1rem var(--font-body); color: var(--jet);
            background: #fff; border: 2px solid rgba(11, 60, 73, .2); border-radius: 10px;
        }
        @media (hover: hover) { .inv-field input:hover, .inv-field select:hover { border-color: var(--verdigris); } }
        .inv-field input:focus, .inv-field select:focus { outline: none; border-color: var(--teal); box-shadow: 0 0 0 3px rgba(255, 182, 39, .6); }
        .inv-hint { font-size: .8rem; color: var(--jet-70); min-height: 1.2em; }
        .inv-total {
            grid-column: 1 / -1; background: var(--ivory); border-radius: 12px; padding: .75rem 1rem;
            display: flex; justify-content: space-between; align-items: center; gap: 1rem; flex-wrap: wrap;
        }
        .inv-total strong { font: 800 1.2rem var(--font-head); color: var(--teal); }
        .inv-form .inv-btn { grid-column: 1 / -1; justify-self: start; }
        .inv-note { margin: 0; color: var(--jet-70); }

        /* Empty */
        .inv-empty { background: var(--frozen); border-radius: var(--radius); padding: 3rem 1.5rem; text-align: center; }
        .inv-empty .inv-stat-icon { margin: 0 auto 1rem; width: 60px; height: 60px; }
        .inv-empty h2 { font-size: 1.5rem; margin-bottom: .5rem; }
        .inv-empty p { margin: 0 auto 1.25rem; max-width: 42ch; color: var(--jet-70); }

        /* Responsive */
        @media (max-width: 1023px) {
            .inv-summary { grid-template-columns: repeat(2, minmax(0, 1fr)); }
        }
        @media (max-width: 760px) {
            .inv-grid { grid-template-columns: 1fr; }
        }
        @media (max-width: 640px) {
            .inv-summary { gap: .6rem; }
            .inv-stat { padding: .8rem; flex-direction: column; align-items: flex-start; gap: .5rem; }
            .inv-panel { padding: 1.1rem; }
            .inv-form { grid-template-columns: 1fr; }
            .inv-form .inv-btn, .inv-actions .inv-btn { width: 100%; }
        }
        @media (prefers-reduced-motion: reduce) {
            .inv * { transition: none !important; }
        }
    </style>
</head>
<body>
    <?php render_nav('../'); ?>

    <div class="dashboard-header">
        <h1>Stockpile inventory</h1>
        <p class="subtitle">See how much of each harvest is left in your warehouse. Stock goes down when a marketplace deal is fulfilled and paid, or when you record a direct sale below.</p>
    </div>

    <!-- Navigation Bar (same pattern as my_listings.php) -->
    <div class="page-navigation-bar">
        <a href="index.php" class="btn-sm secondary">&larr; Back to Seller Dashboard</a>
        <a href="harvest_breakdown.php" class="btn-primary-sm">+ Harvest Breakdown</a>
        <a href="post_listing.php" class="btn-sm">Post Listing</a>
        <a href="my_listings.php" class="btn-sm">My Listings</a>
        <a href="review_bids.php" class="btn-sm">Review Private Bids</a>
    </div>

    <div class="inv">
        <?php if (!$stocks->isEmpty()): ?>
            <section class="inv-summary" aria-label="Inventory summary">
                <div class="inv-stat">
                    <span class="inv-stat-icon"><?= $icons['scale']; ?></span>
                    <div><div class="inv-stat-value"><?= number_format($totalHarvestedAll, 2); ?> kg</div><div class="inv-stat-label">Total harvested</div></div>
                </div>
                <div class="inv-stat">
                    <span class="inv-stat-icon"><?= $icons['truck']; ?></span>
                    <div><div class="inv-stat-value"><?= number_format($totalSoldOrAllocated, 2); ?> kg</div><div class="inv-stat-label">Sold or dispatched</div></div>
                </div>
                <div class="inv-stat main">
                    <span class="inv-stat-icon"><?= $icons['box']; ?></span>
                    <div><div class="inv-stat-value"><?= number_format($totalRemainingAll, 2); ?> kg</div><div class="inv-stat-label">Remaining in stockpile</div></div>
                </div>
                <div class="inv-stat">
                    <span class="inv-stat-icon"><?= $icons['layers']; ?></span>
                    <div><div class="inv-stat-value"><?= $stocks->count(); ?></div><div class="inv-stat-label">Stock lots</div></div>
                </div>
            </section>
        <?php endif; ?>

        <?php if ($stocks->isEmpty()): ?>
            <section class="inv-empty">
                <span class="inv-stat-icon"><?= $icons['box']; ?></span>
                <h2>No stock lots yet</h2>
                <p>Break down a harvest to create your first stock lot.</p>
                <a class="inv-btn inv-btn-primary" href="harvest_breakdown.php">Go to harvest breakdown</a>
            </section>
        <?php else: ?>
            <div class="inv-section-head" style="margin-top:0">
                <h2>Stock lots</h2>
                <p>Lots with less than 20% of the harvest left are marked low stock.</p>
            </div>

            <section class="inv-grid" aria-label="Stock lots">
                <?php foreach ($stocks as $item): ?>
                    <?php
                        $id        = (int)$item->id;
                        $cropName  = $item->cycle->crop->crop_name ?? 'Crop';
                        $grade     = $item->quality_grade ?? 'Standard';
                        $harvested = (float)$item->quantity_harvested_kg;
                        $remaining = (float)$item->quantity_remaining_kg;
                        $committed = (float)$item->listingComponents
                            ->filter(fn($component) => in_array($component->listing->status ?? '', ['available', 'active', 'paused'], true))
                            ->sum('quantity_kg');
                        $committed += (float)$item->listings
                            ->filter(fn($listing) => in_array($listing->status ?? '', ['available', 'active', 'paused'], true) && $listing->components->isEmpty())
                            ->sum('quantity_kg');
                        $pct       = $harvested > 0 ? max(0, min(100, ($remaining / $harvested) * 100)) : 0;
                        if ($remaining <= 0) {
                            $state = 'is-out'; $label = 'Sold out';
                        } elseif ($remaining < ($harvested * 0.2)) {
                            $state = 'is-low'; $label = 'Low stock';
                        } else {
                            $state = 'is-in';  $label = 'In stock';
                        }
                    ?>
                    <article class="inv-card <?= $state; ?>">
                        <div class="inv-card-head">
                            <div class="inv-crop">
                                <span class="inv-crop-icon"><?= $icons['leaf']; ?></span>
                                <div>
                                    <h3><?= inv_e($cropName); ?></h3>
                                    <span class="inv-sub">Lot #<?= $id; ?> &middot; <a href="cycle_details.php?id=<?= (int)$item->cycle_id; ?>">Cycle #<?= (int)$item->cycle_id; ?></a></span>
                                </div>
                            </div>
                            <span class="inv-badge <?= $state; ?>"><?= inv_e($label); ?></span>
                        </div>

                        <div><span class="inv-tag">Grade: <?= inv_e($grade); ?></span></div>

                        <div class="inv-level">
                            <div class="inv-level-top">
                                <span class="inv-level-num"><?= number_format($remaining, 2); ?> kg left</span>
                                <span class="inv-level-pct"><?= number_format($pct, 0); ?>% of harvest</span>
                            </div>
                            <div class="inv-bar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="<?= (int)round($pct); ?>" aria-label="Stock remaining">
                                <span style="width: <?= round($pct, 1); ?>%"></span>
                            </div>
                            <div class="inv-level-foot">
                                Harvested: <?= number_format($harvested, 2); ?> kg
                                <?php if ($committed > 0): ?>
                                    · Reserved in live listings: <?= number_format($committed, 2); ?> kg
                                <?php endif; ?>
                            </div>
                        </div>

                        <div class="inv-actions">
                            <?php if ($remaining > 0): ?>
                                <a class="inv-btn inv-btn-sm inv-btn-primary" href="post_listing.php?stock_id=<?= $id; ?>">Post listing</a>
                            <?php else: ?>
                                <span class="inv-done">All volume dispatched</span>
                            <?php endif; ?>
                        </div>
                    </article>
                <?php endforeach; ?>
            </section>
        <?php endif; ?>

        <div class="inv-section-head">
            <h2>Record a direct farm-gate sale</h2>
            <p>Log a local cash sale to take that quantity out of your stockpile right away.</p>
        </div>

        <section class="inv-panel">
            <?php if ($sellableStocks->isEmpty()): ?>
                <p class="inv-note">You have no stock available to sell. Break down a harvest to add stock.</p>
            <?php else: ?>
                <form class="inv-form" method="POST" action="inventory.php">
                    <input type="hidden" name="action" value="log_local_sale">

                    <div class="inv-field full">
                        <label for="inv-stock">Stock lot</label>
                        <select id="inv-stock" name="stock_id" required>
                            <option value="" data-remaining="0">Choose a stock lot</option>
                            <?php foreach ($sellableStocks as $s): ?>
                                <option value="<?= (int)$s->id; ?>" data-remaining="<?= (float)$s->quantity_remaining_kg; ?>">
                                    Lot #<?= (int)$s->id; ?>: <?= inv_e($s->cycle->crop->crop_name ?? 'Crop'); ?> (<?= number_format((float)$s->quantity_remaining_kg, 2); ?> kg remaining)
                                </option>
                            <?php endforeach; ?>
                        </select>
                    </div>

                    <div class="inv-field">
                        <label for="inv-qty">Quantity sold (kg)</label>
                        <input type="number" id="inv-qty" name="quantity" step="0.01" min="0.01" placeholder="e.g. 100.00" inputmode="decimal" required>
                        <span class="inv-hint" id="inv-qty-hint"></span>
                    </div>

                    <div class="inv-field">
                        <label for="inv-price">Sale price (PHP per kg)</label>
                        <input type="number" id="inv-price" name="price_per_kg" step="0.01" min="0.01" placeholder="e.g. 52.00" inputmode="decimal" required>
                        <span class="inv-hint">Price you were paid for each kilogram.</span>
                    </div>

                    <div class="inv-total" aria-live="polite">
                        <span>Sale total</span>
                        <strong id="inv-sale-total">PHP 0.00</strong>
                    </div>

                    <button type="submit" class="inv-btn inv-btn-primary">Record sale and deduct stock</button>
                </form>
            <?php endif; ?>
        </section>
    </div>

    <footer class="site-footer">
        <p><small>&copy; <?= date('Y'); ?> CropDirect Inventory &amp; Stockpile</small></p>
    </footer>
    </main></div>

<script>
(function () {
    var lot   = document.getElementById('inv-stock');
    var qty   = document.getElementById('inv-qty');
    var price = document.getElementById('inv-price');
    var hint  = document.getElementById('inv-qty-hint');
    var total = document.getElementById('inv-sale-total');
    if (!lot || !qty || !price) return;

    var fmt = { minimumFractionDigits: 2, maximumFractionDigits: 2 };

    function update() {
        var opt = lot.options[lot.selectedIndex];
        var max = parseFloat(opt ? opt.getAttribute('data-remaining') : 0) || 0;
        if (max > 0) {
            qty.max = max;
            hint.textContent = 'Up to ' + max.toLocaleString(undefined, fmt) + ' kg available.';
        } else {
            qty.removeAttribute('max');
            hint.textContent = '';
        }
        var t = (parseFloat(qty.value) || 0) * (parseFloat(price.value) || 0);
        total.textContent = 'PHP ' + t.toLocaleString(undefined, fmt);
    }

    lot.addEventListener('change', update);
    qty.addEventListener('input', update);
    price.addEventListener('input', update);
    update();
})();
</script>
</body>
</html>