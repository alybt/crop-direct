<?php
require_once __DIR__ . '/../init.php';

use App\Models\Listing;
use App\Services\ListingCompositionService;
use Illuminate\Validation\ValidationException;

$user = require_role(['manager'], '../');

const LISTING_STATUSES = ['available', 'paused', 'completed'];

/* ------------------------------------------------------------------
 * POST: update listing / toggle status
 * ------------------------------------------------------------------ */
if (($_SERVER['REQUEST_METHOD'] ?? 'GET') === 'POST' && isset($_POST['action'])) {
    $listingId = (int)($_POST['listing_id'] ?? 0);

    // Only the owner (farmer) of the listing's cycle may change it.
    $listing = Listing::where('id', $listingId)
        ->whereHas('stock.cycle', function ($q) use ($user) {
            $q->where('farmer_id', $user->id);
        })->with('components')->first();

    if (!$listing) {
        set_flash('error', 'Listing not found or you do not have access to it.');
    } elseif ($_POST['action'] === 'cancel_listing') {
        try {
            app(ListingCompositionService::class)->cancel($listing, (int)$user->id);
            set_flash('success', "Listing #{$listing->id} cancelled and its source quantities returned to inventory.");
        } catch (ValidationException $exception) {
            $errors = $exception->errors();
            $firstError = reset($errors);
            set_flash('error', $firstError[0] ?? 'The listing could not be cancelled.');
        }
    } elseif ($_POST['action'] === 'update_listing') {
        $newPrice  = (float)($_POST['asking_price_per_kg'] ?? 0);
        $newQty    = (float)($_POST['quantity_kg'] ?? 0);
        $newStatus = strtolower(trim((string)($_POST['status'] ?? 'available')));

        if (in_array($listing->status, ['cancelled', 'completed'], true)) {
            set_flash('error', 'Cancelled or completed listings cannot be edited or reopened.');
        } elseif ($newPrice <= 0 || $newQty <= 0) {
            set_flash('error', 'Enter a price and quantity greater than zero.');
        } elseif (!in_array($newStatus, LISTING_STATUSES, true)) {
            set_flash('error', 'Choose a valid status.');
        } elseif ($listing->components->isNotEmpty() && abs($newQty - (float)$listing->quantity_kg) > 0.001) {
            set_flash('error', 'A mixed listing quantity is based on its source lots. Cancel it and create a new listing to change the mix.');
        } else {
            $listing->asking_price_per_kg = $newPrice;
            $listing->quantity_kg         = $newQty;
            $listing->status              = $newStatus;
            $listing->save();
            set_flash('success', "Listing #{$listing->id} saved.");
        }
    } elseif ($_POST['action'] === 'toggle_status') {
        if (in_array($listing->status, ['cancelled', 'completed'], true)) {
            set_flash('error', 'Cancelled or completed listings cannot be reopened.');
        } else {
            $isLive = in_array($listing->status, ['available', 'active'], true);
            $listing->status = $isLive ? 'paused' : 'available';
            $listing->save();
            set_flash('success', $isLive
                ? "Listing #{$listing->id} paused."
                : "Listing #{$listing->id} is available again.");
        }
    }

    header('Location: my_listings.php');
    exit;
}

/* ------------------------------------------------------------------
 * Data
 * ------------------------------------------------------------------ */
$listings = Listing::whereHas('stock.cycle', function ($q) use ($user) {
        $q->where('farmer_id', $user->id);
    })
    ->with(['stock.cycle.crop', 'offers', 'components.stock.cycle.crop'])
    ->orderBy('id', 'desc')
    ->get();

$totalListings = $listings->count();
$liveListings  = $listings->filter(fn($l) => in_array($l->status, ['available', 'active'], true))->count();
$totalBids     = $listings->sum(fn($l) => $l->offers->count());
$totalValue    = $listings->sum(fn($l) => (float)$l->quantity_kg * (float)$l->asking_price_per_kg);

function ml_status_class(?string $s): string {
    $s = strtolower((string)$s);
    if ($s === 'available' || $s === 'active') return 'is-live';
    if ($s === 'completed') return 'is-done';
    return 'is-paused';
}

// Prefixed so it can never collide with helpers defined in init.php or the framework.
function ml_e($v): string {
    return htmlspecialchars((string)$v, ENT_QUOTES, 'UTF-8');
}

$icons = [
    'leaf'  => '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M11 20A7 7 0 0 1 9.8 6.1C15.5 5 17 4.5 19 2c1 2 2 4.2 2 8 0 5.5-4.8 10-10 10Z"/><path d="M2 21c0-3 1.9-5.5 6-7"/></svg>',
    'list'  => '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/></svg>',
    'check' => '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="m8 12 3 3 5-6"/></svg>',
    'bid'   => '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>',
    'coin'  => '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M14.5 9a2.5 2.5 0 0 0-2.5-1.5c-1.4 0-2.5.8-2.5 2s1 1.7 2.5 2 2.5.8 2.5 2-1.1 2-2.5 2A2.7 2.7 0 0 1 9.5 14.5M12 6v1.5M12 16.5V18"/></svg>',
    'chev'  => '<svg class="ml-chev" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>',
];
?>
<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>CropDirect - My Listings</title>
    <link rel="preconnect" href="https://fonts.googleapis.com">
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
    <link href="https://fonts.googleapis.com/css2?family=Bricolage+Grotesque:wght@600;700;800&family=DM+Sans:wght@400;500;700&display=swap" rel="stylesheet">
    <style>
        /* Same top action bar used on cycle_details.php */
        .page-navigation-bar {
            display: flex;
            gap: 10px;
            align-items: center;
            flex-wrap: wrap;
            margin-bottom: 24px;
        }

        /* Everything below is scoped to .ml and uses an ml- prefix, so it
           cannot clash with the global stylesheet that render_nav() loads. */
        .ml {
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
        .ml *, .ml *::before, .ml *::after { box-sizing: border-box; }
        .ml h2, .ml h3 { font-family: var(--font-head); color: var(--teal); line-height: 1.15; margin: 0; }
        .ml :focus-visible { outline: 3px solid var(--teal); outline-offset: 2px; border-radius: 6px; }

        /* Buttons */
        .ml-btn {
            display: inline-flex; align-items: center; justify-content: center; gap: .5rem;
            min-height: 44px; padding: .6rem 1.15rem;
            border: 0; border-radius: 12px;
            font: 700 .95rem/1 var(--font-body);
            text-decoration: none; cursor: pointer;
            transition: background .15s, transform .1s;
        }
        .ml-btn:active { transform: translateY(1px); }
        .ml-btn-primary { background: var(--amber); color: var(--teal); box-shadow: 0 4px 0 rgba(11, 60, 73, .18); }
        .ml-btn-secondary { background: var(--tangerine); color: var(--jet); }
        .ml-btn-ghost { background: transparent; color: var(--teal); border: 2px solid var(--teal); }
        .ml-btn-sm { min-height: 40px; padding: .5rem .9rem; font-size: .88rem; border-radius: 10px; }
        @media (hover: hover) {
            .ml-btn-primary:hover { background: var(--tangerine); color: var(--jet); }
            .ml-btn-secondary:hover { background: var(--amber); }
            .ml-btn-ghost:hover { background: var(--teal); color: var(--ivory); }
        }

        /* Summary */
        .ml-summary { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: .9rem; margin-bottom: 1.75rem; }
        .ml-stat {
            background: var(--frozen); border-radius: var(--radius);
            padding: 1rem 1.1rem; display: flex; align-items: center; gap: .85rem; min-width: 0;
        }
        .ml-stat-icon {
            flex: none; width: 42px; height: 42px; display: grid; place-items: center;
            background: var(--ivory); color: var(--verdigris); border-radius: 12px;
        }
        .ml-stat-value { font: 800 1.35rem/1.1 var(--font-head); color: var(--teal); overflow-wrap: anywhere; }
        .ml-stat-label { font-size: .85rem; color: var(--jet-70); }

        /* Cards */
        .ml-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 1.25rem; }
        .ml-card {
            background: var(--frozen); border-radius: var(--radius); box-shadow: var(--shadow);
            padding: 1.25rem; display: flex; flex-direction: column; gap: 1rem;
            border-top: 6px solid var(--verdigris); min-width: 0; margin: 0;
        }
        .ml-card.is-paused { border-top-color: var(--tangerine); }
        .ml-card.is-done { border-top-color: var(--teal); }

        .ml-card-head { display: flex; justify-content: space-between; align-items: flex-start; gap: .75rem; }
        .ml-crop { display: flex; align-items: center; gap: .7rem; min-width: 0; }
        .ml-crop-icon {
            flex: none; width: 46px; height: 46px; display: grid; place-items: center;
            border-radius: 14px; background: var(--ivory); color: var(--verdigris);
        }
        .ml-crop h2 { font-size: 1.3rem; overflow-wrap: anywhere; }
        .ml-listing-id { font-size: .82rem; color: var(--jet-70); }

        .ml-badge {
            display: inline-flex; align-items: center; gap: .4rem;
            padding: .3rem .7rem; border-radius: 999px;
            font-size: .78rem; font-weight: 700;
            background: var(--ivory); color: var(--teal); white-space: nowrap;
        }
        .ml-badge::before { content: ""; width: 8px; height: 8px; border-radius: 50%; background: currentColor; }
        .ml-badge.is-live::before { background: var(--verdigris); }
        .ml-badge.is-paused::before { background: var(--tangerine); }
        .ml-badge.is-done::before { background: var(--teal); }

        .ml-tag {
            display: inline-block; padding: .2rem .6rem; border-radius: 8px;
            background: var(--pink); color: var(--jet); font-size: .78rem; font-weight: 700;
        }

        .ml-metrics { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: .6rem; margin: 0; }
        .ml-metric { background: var(--ivory); border-radius: 12px; padding: .65rem .75rem; min-width: 0; }
        .ml-metric dt { font-size: .76rem; color: var(--jet-70); margin: 0 0 .15rem; }
        .ml-metric dd { margin: 0; font: 700 1.02rem/1.25 var(--font-head); color: var(--teal); overflow-wrap: anywhere; }
        .ml-metric.total dd { color: var(--jet); }

        .ml-bids {
            display: flex; align-items: center; justify-content: space-between; gap: .75rem;
            min-height: 44px; padding: .7rem .9rem; border-radius: 12px;
            background: var(--ivory); text-decoration: none; font-weight: 700; color: var(--teal);
            border: 2px solid transparent; transition: border-color .15s;
        }
        @media (hover: hover) { .ml-bids:hover { border-color: var(--tangerine); } }
        .ml-bids-count {
            display: inline-grid; place-items: center; min-width: 28px; height: 28px; padding: 0 .5rem;
            border-radius: 999px; background: var(--pink); color: var(--jet); font-size: .85rem;
        }
        .ml-bids-count.zero { background: var(--frozen); color: var(--jet-70); }

        .ml-actions { display: flex; gap: .6rem; flex-wrap: wrap; align-items: center; }
        .ml-actions form { margin: 0; }

        .ml-edit { border-top: 1px dashed var(--line); padding-top: .85rem; }
        .ml-edit > summary {
            cursor: pointer; list-style: none; min-height: 44px;
            display: flex; align-items: center; justify-content: space-between;
            font-weight: 700; color: var(--teal);
        }
        .ml-edit > summary::-webkit-details-marker { display: none; }
        .ml-edit > summary .ml-chev { transition: transform .2s; }
        .ml-edit[open] > summary .ml-chev { transform: rotate(180deg); }

        .ml-form { margin: .6rem 0 0; display: grid; grid-template-columns: 1fr 1fr; gap: .8rem; }
        .ml-field { display: flex; flex-direction: column; gap: .3rem; min-width: 0; }
        .ml-field.full { grid-column: 1 / -1; }
        .ml-field label { font-size: .82rem; font-weight: 700; color: var(--teal); margin: 0; }
        .ml-field input, .ml-field select {
            width: 100%; min-height: 44px; padding: .55rem .75rem; margin: 0;
            font: 500 1rem var(--font-body); color: var(--jet);
            background: #fff; border: 2px solid rgba(11, 60, 73, .2); border-radius: 10px;
        }
        @media (hover: hover) { .ml-field input:hover, .ml-field select:hover { border-color: var(--verdigris); } }
        .ml-field input:focus, .ml-field select:focus { outline: none; border-color: var(--teal); box-shadow: 0 0 0 3px rgba(255, 182, 39, .6); }
        .ml-form .ml-btn { grid-column: 1 / -1; }

        .ml-empty { background: var(--frozen); border-radius: var(--radius); padding: 3rem 1.5rem; text-align: center; }
        .ml-empty .ml-stat-icon { margin: 0 auto 1rem; width: 60px; height: 60px; }
        .ml-empty h2 { font-size: 1.5rem; margin-bottom: .5rem; }
        .ml-empty p { margin: 0 auto 1.25rem; max-width: 42ch; color: var(--jet-70); }

        /* Responsive */
        @media (max-width: 1023px) {
            .ml-summary { grid-template-columns: repeat(2, minmax(0, 1fr)); }
        }
        @media (max-width: 760px) {
            .ml-grid { grid-template-columns: 1fr; }
        }
        @media (max-width: 640px) {
            .ml-summary { gap: .6rem; }
            .ml-stat { padding: .8rem; flex-direction: column; align-items: flex-start; gap: .5rem; }
            .ml-metrics { grid-template-columns: 1fr 1fr; }
            .ml-metric.total { grid-column: 1 / -1; }
            .ml-form { grid-template-columns: 1fr; }
            .ml-actions, .ml-actions form { width: 100%; }
            .ml-actions .ml-btn { width: 100%; }
        }
        @media (prefers-reduced-motion: reduce) {
            .ml * { transition: none !important; }
        }
    </style>
</head>
<body>
    <?php render_nav('../'); ?>

    <div class="dashboard-header">
        <h1>My marketplace listings</h1>
        <p class="subtitle">Track your produce on the marketplace, adjust your asking price as demand changes, and relist items when you're ready.</p>
    </div>

    <!-- Navigation Bar (same pattern as cycle_details.php) -->
    <div class="page-navigation-bar">
        <a href="index.php" class="btn-sm secondary">&larr; Back to Seller Dashboard</a>
        <a href="post_listing.php" class="btn-primary-sm">+ New Listing</a>
        <a href="review_bids.php" class="btn-sm">Review Private Bids</a>
        <a href="inventory.php" class="btn-sm">Inventory Stockpile</a>
    </div>

    <div class="ml">
        <?php if (!$listings->isEmpty()): ?>
            <section class="ml-summary" aria-label="Listing summary">
                <div class="ml-stat">
                    <span class="ml-stat-icon"><?= $icons['list']; ?></span>
                    <div><div class="ml-stat-value"><?= $totalListings; ?></div><div class="ml-stat-label">Total listings</div></div>
                </div>
                <div class="ml-stat">
                    <span class="ml-stat-icon"><?= $icons['check']; ?></span>
                    <div><div class="ml-stat-value"><?= $liveListings; ?></div><div class="ml-stat-label">Available now</div></div>
                </div>
                <div class="ml-stat">
                    <span class="ml-stat-icon"><?= $icons['bid']; ?></span>
                    <div><div class="ml-stat-value"><?= $totalBids; ?></div><div class="ml-stat-label">Private bids</div></div>
                </div>
                <div class="ml-stat">
                    <span class="ml-stat-icon"><?= $icons['coin']; ?></span>
                    <div><div class="ml-stat-value">PHP <?= number_format($totalValue, 2); ?></div><div class="ml-stat-label">Total lot value</div></div>
                </div>
            </section>
        <?php endif; ?>

        <?php if ($listings->isEmpty()): ?>
            <section class="ml-empty">
                <span class="ml-stat-icon"><?= $icons['leaf']; ?></span>
                <h2>No listings yet</h2>
                <p>Post a listing from your harvest stock and buyers can start sending you bids.</p>
                <a class="ml-btn ml-btn-primary" href="post_listing.php">Post your first listing</a>
            </section>
        <?php else: ?>
            <section class="ml-grid" aria-label="Your listings">
                <?php foreach ($listings as $item): ?>
                    <?php
                        $id         = (int)$item->id;
                        $cropName   = $item->stock->cycle->crop->crop_name ?? 'Crop';
                        $components = $item->components;
                        $grades     = $components->isNotEmpty()
                            ? $components->map(fn($component) => $component->stock->quality_grade ?? 'Standard')->unique()->values()
                            : collect([$item->stock->quality_grade ?? 'Standard']);
                        $grade      = $grades->count() > 1
                            ? 'Mixed grades'
                            : ($components->count() > 1
                                ? $grades->first() . ' · ' . $components->count() . ' batches'
                                : $grades->first());
                        $puhunan    = $components->sum(fn($component) => (float)$component->quantity_kg * (float)$component->puhunan_per_kg);
                        $qty        = (float)$item->quantity_kg;
                        $price      = (float)$item->asking_price_per_kg;
                        $tot        = $qty * $price;
                        $bidCount   = $item->offers->count();
                        $statusText = strtolower((string)($item->status ?? 'available'));
                        $isLive     = in_array($statusText, ['available', 'active'], true);
                        $canManage  = !in_array($statusText, ['cancelled', 'completed'], true);
                        $canCancel  = in_array($statusText, ['available', 'active', 'paused'], true);
                        $selStatus  = $statusText === 'active' ? 'available' : $statusText;
                        $sc         = ml_status_class($statusText);
                        $label      = $statusText === 'active' ? 'Available' : ucfirst($statusText);
                    ?>
                    <article class="ml-card <?= $sc; ?>">
                        <div class="ml-card-head">
                            <div class="ml-crop">
                                <span class="ml-crop-icon"><?= $icons['leaf']; ?></span>
                                <div>
                                    <h2><?= ml_e($cropName); ?></h2>
                                    <span class="ml-listing-id">Listing #<?= $id; ?></span>
                                </div>
                            </div>
                            <span class="ml-badge <?= $sc; ?>"><?= ml_e($label); ?></span>
                        </div>

                        <div><span class="ml-tag">Grade / mix: <?= ml_e($grade); ?></span></div>

                        <?php if ($components->isNotEmpty()): ?>
                            <div class="ml-sub">
                                <?php foreach ($components as $component): ?>
                                    <span><?= ml_e($component->stock->quality_grade ?? 'Standard'); ?> · Lot #<?= (int)$component->stock_id; ?> · <?= number_format((float)$component->quantity_kg, 2); ?> kg · PHP <?= number_format((float)$component->puhunan_per_kg, 2); ?>/kg</span><br>
                                <?php endforeach; ?>
                            </div>
                        <?php endif; ?>

                        <dl class="ml-metrics">
                            <div class="ml-metric"><dt>Quantity</dt><dd><?= number_format($qty, 2); ?> kg</dd></div>
                            <div class="ml-metric"><dt>Asking rate</dt><dd>PHP <?= number_format($price, 2); ?>/kg</dd></div>
                            <div class="ml-metric total"><dt>Total lot value</dt><dd>PHP <?= number_format($tot, 2); ?></dd></div>
                            <?php if ($components->isNotEmpty()): ?>
                                <div class="ml-metric"><dt>Allocated puhunan</dt><dd>PHP <?= number_format($puhunan, 2); ?></dd></div>
                            <?php endif; ?>
                        </dl>

                        <a class="ml-bids" href="review_bids.php?listing_id=<?= $id; ?>">
                            <span>Private bids received</span>
                            <span class="ml-bids-count <?= $bidCount === 0 ? 'zero' : ''; ?>"><?= $bidCount; ?></span>
                        </a>

                        <div class="ml-actions">
                            <?php if ($canManage): ?>
                                <form method="POST" action="my_listings.php">
                                    <input type="hidden" name="action" value="toggle_status">
                                    <input type="hidden" name="listing_id" value="<?= $id; ?>">
                                    <button type="submit" class="ml-btn ml-btn-sm <?= $isLive ? 'ml-btn-secondary' : 'ml-btn-primary'; ?>">
                                        <?= $isLive ? 'Pause listing' : 'Resume listing'; ?>
                                    </button>
                                </form>
                            <?php endif; ?>
                            <?php if ($canCancel): ?>
                                <form method="POST" action="my_listings.php" onsubmit="return confirm('Cancel this listing and return its source quantities to inventory?');">
                                    <input type="hidden" name="action" value="cancel_listing">
                                    <input type="hidden" name="listing_id" value="<?= $id; ?>">
                                    <button type="submit" class="ml-btn ml-btn-sm ml-btn-ghost">Cancel listing</button>
                                </form>
                            <?php endif; ?>
                            <a class="ml-btn ml-btn-sm ml-btn-ghost" href="review_bids.php?listing_id=<?= $id; ?>">Review bids</a>
                        </div>

                        <?php if ($canManage): ?>
                        <details class="ml-edit">
                            <summary>Edit price, <?= $components->isNotEmpty() ? 'status' : 'quantity or status'; ?> <?= $icons['chev']; ?></summary>
                            <form class="ml-form" method="POST" action="my_listings.php">
                                <input type="hidden" name="action" value="update_listing">
                                <input type="hidden" name="listing_id" value="<?= $id; ?>">

                                <div class="ml-field">
                                    <label for="price-<?= $id; ?>">Price per kg (PHP)</label>
                                    <input id="price-<?= $id; ?>" type="number" name="asking_price_per_kg" step="0.01" min="0.01" value="<?= number_format($price, 2, '.', ''); ?>" inputmode="decimal" required>
                                </div>
                                <div class="ml-field">
                                    <label for="qty-<?= $id; ?>">Quantity (kg)</label>
                                    <input id="qty-<?= $id; ?>" type="number" name="quantity_kg" step="0.01" min="0.01" value="<?= number_format($qty, 2, '.', ''); ?>" inputmode="decimal" <?= $components->isNotEmpty() ? 'readonly' : ''; ?> required>
                                    <?php if ($components->isNotEmpty()): ?>
                                        <small>To change this mix, cancel the listing and publish it again with new source quantities.</small>
                                    <?php endif; ?>
                                </div>
                                <div class="ml-field full">
                                    <label for="status-<?= $id; ?>">Status</label>
                                    <select id="status-<?= $id; ?>" name="status">
                                        <?php foreach (LISTING_STATUSES as $opt): ?>
                                            <option value="<?= $opt; ?>" <?= $selStatus === $opt ? 'selected' : ''; ?>><?= ucfirst($opt); ?></option>
                                        <?php endforeach; ?>
                                    </select>
                                </div>
                                <button type="submit" class="ml-btn ml-btn-primary">Save changes</button>
                            </form>
                        </details>
                        <?php endif; ?>
                    </article>
                <?php endforeach; ?>
            </section>
        <?php endif; ?>
    </div>

    <footer class="site-footer">
        <p><small>&copy; <?= date('Y'); ?> CropDirect Listing Management</small></p>
    </footer>
    </main></div>
</body>
</html>