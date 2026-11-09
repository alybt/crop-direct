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

// Summary figures for the header strip
$totalListings = $listings->count();
$liveListings  = $listings->filter(fn($l) => in_array($l->status, ['available', 'active'], true))->count();
$totalBids     = $listings->sum(fn($l) => $l->offers->count());
$totalValue    = $listings->sum(fn($l) => (float)$l->quantity_kg * (float)$l->asking_price_per_kg);

function status_class(?string $s): string {
    $s = strtolower((string)$s);
    if ($s === 'available' || $s === 'active') return 'is-live';
    if ($s === 'paused') return 'is-paused';
    if ($s === 'completed') return 'is-done';
    return 'is-paused';
}
?>
<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>CropDirect - My Listings Management</title>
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

        h1, h2, h3 {
            font-family: var(--font-head);
            color: var(--teal);
            line-height: 1.15;
            margin: 0;
        }

        a { color: var(--teal); }

        :focus-visible {
            outline: 3px solid var(--teal);
            outline-offset: 2px;
            border-radius: 6px;
        }

        /* ---------- Navbar ---------- */
        .topbar { background: var(--teal); color: var(--ivory); box-shadow: 0 2px 12px rgba(11, 60, 73, .25); }
        .topbar-inner { max-width: 1180px; margin: 0 auto; padding: .6rem 1.25rem; display: flex; align-items: center; flex-wrap: wrap; gap: .35rem 1rem; }
        .brand { order: 1; display: flex; align-items: center; gap: .5rem; font-family: var(--font-head); font-weight: 800; font-size: 1.15rem; color: var(--ivory); text-decoration: none; }
        .brand-mark { width: 30px; height: 30px; display: grid; place-items: center; background: var(--amber); border-radius: 9px; color: var(--teal); }
        .brand-mark svg { width: 18px; height: 18px; }

        /* render_nav() output is flattened into the bar: user line on the right of the brand, links on a compact second row */
        .nav-slot { display: contents; }
        .nav-slot hr, .nav-slot br { display: none; }
        .nav-slot > *:not(nav):not(ul):not(hr) { order: 2; margin: 0 0 0 auto; font-size: .8rem; line-height: 1.3; color: rgba(255, 244, 224, .82); }
        .nav-slot strong, .nav-slot b { color: var(--ivory); }
        .nav-slot nav, .nav-slot ul { order: 3; flex: 1 0 100%; display: flex; flex-wrap: wrap; align-items: center; gap: .15rem .25rem; margin: 0; padding: 0; list-style: none; font-size: 0; }
        .nav-slot li { display: contents; }
        .nav-slot a { display: inline-block; padding: .3rem .65rem; border-radius: 999px; color: var(--ivory); text-decoration: none; font-weight: 500; font-size: .84rem; line-height: 1.3; transition: background .15s, color .15s; }
        .nav-slot a:hover { background: var(--tangerine); color: var(--jet); }

        /* ---------- Layout ---------- */
        main {
            width: 100%;
            max-width: 1180px;
            margin: 0 auto;
            padding: 2rem 1.25rem 3rem;
            flex: 1;
        }

        .page-head {
            display: flex;
            align-items: flex-end;
            justify-content: space-between;
            gap: 1.25rem;
            flex-wrap: wrap;
            margin-bottom: 1.5rem;
        }
        .page-head h1 { font-size: clamp(1.9rem, 4vw, 2.7rem); font-weight: 800; letter-spacing: -.02em; }
        .page-head p { margin: .5rem 0 0; max-width: 56ch; color: var(--jet-70); }

        /* ---------- Buttons ---------- */
        .btn {
            display: inline-flex;
            align-items: center;
            justify-content: center;
            gap: .5rem;
            min-height: 44px;
            padding: .6rem 1.15rem;
            border: 0;
            border-radius: 12px;
            font: 700 .95rem/1 var(--font-body);
            text-decoration: none;
            cursor: pointer;
            transition: background .15s, transform .1s, box-shadow .15s;
        }
        .btn:active { transform: translateY(1px); }
        .btn-primary { background: var(--amber); color: var(--teal); box-shadow: 0 4px 0 rgba(11, 60, 73, .18); }
        .btn-primary:hover { background: var(--tangerine); color: var(--jet); }
        .btn-secondary { background: var(--tangerine); color: var(--jet); }
        .btn-secondary:hover { background: var(--amber); }
        .btn-ghost { background: transparent; color: var(--teal); border: 2px solid var(--teal); }
        .btn-ghost:hover { background: var(--teal); color: var(--ivory); }
        .btn-sm { min-height: 40px; padding: .5rem .9rem; font-size: .88rem; border-radius: 10px; }

        /* ---------- Summary strip ---------- */
        .summary {
            display: grid;
            grid-template-columns: repeat(4, 1fr);
            gap: .9rem;
            margin-bottom: 2rem;
        }
        .stat {
            background: var(--frozen);
            border-radius: var(--radius);
            padding: 1rem 1.1rem;
            display: flex;
            align-items: center;
            gap: .85rem;
        }
        .stat-icon {
            flex: none;
            width: 42px; height: 42px;
            display: grid; place-items: center;
            background: var(--ivory);
            color: var(--verdigris);
            border-radius: 12px;
        }
        .stat-value { font: 800 1.35rem/1.1 var(--font-head); color: var(--teal); }
        .stat-label { font-size: .85rem; color: var(--jet-70); }

        /* ---------- Listing cards ---------- */
        .grid {
            display: grid;
            grid-template-columns: repeat(2, minmax(0, 1fr));
            gap: 1.25rem;
        }
        .card {
            background: var(--frozen);
            border-radius: var(--radius);
            box-shadow: var(--shadow);
            padding: 1.25rem;
            display: flex;
            flex-direction: column;
            gap: 1rem;
            border-top: 6px solid var(--verdigris);
        }
        .card.is-paused { border-top-color: var(--tangerine); }
        .card.is-done   { border-top-color: var(--teal); }

        .card-head {
            display: flex;
            justify-content: space-between;
            align-items: flex-start;
            gap: .75rem;
        }
        .crop-title { display: flex; align-items: center; gap: .7rem; min-width: 0; }
        .crop-icon {
            flex: none;
            width: 46px; height: 46px;
            display: grid; place-items: center;
            border-radius: 14px;
            background: var(--ivory);
            color: var(--verdigris);
        }
        .crop-title h2 { font-size: 1.3rem; overflow-wrap: anywhere; }
        .listing-id { font-size: .82rem; color: var(--jet-70); }

        .badge {
            display: inline-flex;
            align-items: center;
            gap: .4rem;
            padding: .3rem .7rem;
            border-radius: 999px;
            font-size: .78rem;
            font-weight: 700;
            background: var(--ivory);
            color: var(--teal);
            white-space: nowrap;
        }
        .badge::before {
            content: "";
            width: 8px; height: 8px;
            border-radius: 50%;
            background: currentColor;
        }
        .badge.is-live::before   { background: var(--verdigris); }
        .badge.is-paused::before { background: var(--tangerine); }
        .badge.is-done::before   { background: var(--teal); }

        .tag {
            display: inline-block;
            padding: .2rem .6rem;
            border-radius: 8px;
            background: var(--pink);
            color: var(--jet);
            font-size: .78rem;
            font-weight: 700;
        }

        .metrics {
            display: grid;
            grid-template-columns: repeat(3, 1fr);
            gap: .6rem;
            margin: 0;
        }
        .metric {
            background: var(--ivory);
            border-radius: 12px;
            padding: .65rem .75rem;
            min-width: 0;
        }
        .metric dt { font-size: .76rem; color: var(--jet-70); margin: 0 0 .15rem; }
        .metric dd { margin: 0; font: 700 1.02rem/1.25 var(--font-head); color: var(--teal); overflow-wrap: anywhere; }
        .metric.total dd { color: var(--jet); }

        .bids-link {
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: .75rem;
            padding: .7rem .9rem;
            border-radius: 12px;
            background: var(--ivory);
            text-decoration: none;
            font-weight: 700;
            color: var(--teal);
            border: 2px solid transparent;
            transition: border-color .15s, background .15s;
        }
        .bids-link:hover { border-color: var(--tangerine); }
        .bids-count {
            display: inline-grid; place-items: center;
            min-width: 28px; height: 28px; padding: 0 .5rem;
            border-radius: 999px;
            background: var(--pink);
            color: var(--jet);
            font-size: .85rem;
        }
        .bids-count.zero { background: var(--frozen); color: var(--jet-70); }

        .card-actions { display: flex; gap: .6rem; flex-wrap: wrap; align-items: center; }
        .card-actions form { margin: 0; }

        /* Edit panel */
        details.edit {
            border-top: 1px dashed var(--line);
            padding-top: .85rem;
        }
        details.edit > summary {
            cursor: pointer;
            list-style: none;
            display: flex;
            align-items: center;
            justify-content: space-between;
            font-weight: 700;
            color: var(--teal);
            padding: .2rem 0;
        }
        details.edit > summary::-webkit-details-marker { display: none; }
        details.edit > summary .chev { transition: transform .2s; }
        details.edit[open] > summary .chev { transform: rotate(180deg); }

        .edit-form {
            margin-top: .9rem;
            display: grid;
            grid-template-columns: 1fr 1fr;
            gap: .8rem;
        }
        .field { display: flex; flex-direction: column; gap: .3rem; min-width: 0; }
        .field.full { grid-column: 1 / -1; }
        .field label { font-size: .82rem; font-weight: 700; color: var(--teal); }
        .field input, .field select {
            width: 100%;
            min-height: 44px;
            padding: .55rem .75rem;
            font: 500 1rem var(--font-body);
            color: var(--jet);
            background: #fff;
            border: 2px solid rgba(11, 60, 73, .2);
            border-radius: 10px;
        }
        .field input:hover, .field select:hover { border-color: var(--verdigris); }
        .field input:focus, .field select:focus { outline: none; border-color: var(--teal); box-shadow: 0 0 0 3px rgba(255, 182, 39, .6); }
        .edit-form .btn { grid-column: 1 / -1; }

        /* ---------- Empty state ---------- */
        .empty {
            background: var(--frozen);
            border-radius: var(--radius);
            padding: 3rem 1.5rem;
            text-align: center;
        }
        .empty .stat-icon { margin: 0 auto 1rem; width: 60px; height: 60px; }
        .empty h2 { font-size: 1.5rem; margin-bottom: .5rem; }
        .empty p { margin: 0 auto 1.25rem; max-width: 42ch; color: var(--jet-70); }

        /* ---------- Quick links ---------- */
        .quick-links {
            margin-top: 2.25rem;
            display: flex;
            flex-wrap: wrap;
            gap: .6rem;
        }

        /* ---------- Footer ---------- */
        .footer {
            background: var(--jet);
            color: rgba(255, 244, 224, .78);
            font-size: .9rem;
        }
        .footer-inner {
            max-width: 1180px;
            margin: 0 auto;
            padding: 1.4rem 1.25rem;
            display: flex;
            justify-content: space-between;
            flex-wrap: wrap;
            gap: .5rem 1rem;
        }
        .footer strong { color: var(--amber); font-family: var(--font-head); }

        /* ---------- Responsive ---------- */
        @media (max-width: 980px) {
            .summary { grid-template-columns: repeat(2, 1fr); }
        }
        @media (max-width: 760px) {
            .grid { grid-template-columns: 1fr; }
        }
        @media (max-width: 480px) {
            main { padding-top: 1.5rem; }
            .summary { gap: .6rem; }
            .stat { padding: .8rem; flex-direction: column; align-items: flex-start; gap: .5rem; }
            .metrics { grid-template-columns: 1fr 1fr; }
            .metric.total { grid-column: 1 / -1; }
            .edit-form { grid-template-columns: 1fr; }
            .card-actions .btn, .page-head .btn, .quick-links .btn { width: 100%; }
        }
        @media (prefers-reduced-motion: reduce) {
            * { transition: none !important; }
        }
    </style>
</head>
<body>

<?php
// Small inline icon helper
$icons = [
    'leaf'  => '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M11 20A7 7 0 0 1 9.8 6.1C15.5 5 17 4.5 19 2c1 2 2 4.2 2 8 0 5.5-4.8 10-10 10Z"/><path d="M2 21c0-3 1.9-5.5 6-7"/></svg>',
    'list'  => '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/></svg>',
    'check' => '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="m8 12 3 3 5-6"/></svg>',
    'bid'   => '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>',
    'coin'  => '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M14.5 9a2.5 2.5 0 0 0-2.5-1.5c-1.4 0-2.5.8-2.5 2s1 1.7 2.5 2 2.5.8 2.5 2-1.1 2-2.5 2A2.7 2.7 0 0 1 9.5 14.5M12 6v1.5M12 16.5V18"/></svg>',
    'chev'  => '<svg class="chev" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>',
];
?>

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
        <div>
            <h1>My marketplace listings</h1>
            <p>Track your produce on the marketplace, adjust your asking price as demand changes, and relist items when you're ready.</p>
        </div>
        <a class="btn btn-primary" href="post_listing.php">+ New listing</a>
    </div>

    <?php if (!$listings->isEmpty()): ?>
        <section class="summary" aria-label="Listing summary">
            <div class="stat">
                <span class="stat-icon"><?= $icons['list']; ?></span>
                <div><div class="stat-value"><?= $totalListings; ?></div><div class="stat-label">Total listings</div></div>
            </div>
            <div class="stat">
                <span class="stat-icon"><?= $icons['check']; ?></span>
                <div><div class="stat-value"><?= $liveListings; ?></div><div class="stat-label">Available now</div></div>
            </div>
            <div class="stat">
                <span class="stat-icon"><?= $icons['bid']; ?></span>
                <div><div class="stat-value"><?= $totalBids; ?></div><div class="stat-label">Private bids</div></div>
            </div>
            <div class="stat">
                <span class="stat-icon"><?= $icons['coin']; ?></span>
                <div><div class="stat-value">PHP <?= number_format($totalValue, 0); ?></div><div class="stat-label">Total lot value</div></div>
            </div>
        </section>
    <?php endif; ?>

    <?php if ($listings->isEmpty()): ?>
        <section class="empty">
            <span class="stat-icon"><?= $icons['leaf']; ?></span>
            <h2>No listings yet</h2>
            <p>Post a listing from your harvest stock and buyers can start sending you bids.</p>
            <a class="btn btn-primary" href="post_listing.php">Post your first listing</a>
        </section>
    <?php else: ?>
        <section class="grid" aria-label="Your listings">
            <?php foreach ($listings as $item): ?>
                <?php
                    $cropName = $item->stock->cycle->crop->crop_name ?? 'Crop';
                    $grade = $item->stock->quality_grade ?? 'Standard';
                    $qty = (float)$item->quantity_kg;
                    $price = (float)$item->asking_price_per_kg;
                    $tot = $qty * $price;
                    $bidCount = $item->offers->count();
                    $isLive = ($item->status === 'available' || $item->status === 'active');
                    $statusText = $item->status ?? 'available';
                    $sc = status_class($statusText);
                ?>
                <article class="card <?= $sc; ?>">
                    <div class="card-head">
                        <div class="crop-title">
                            <span class="crop-icon"><?= $icons['leaf']; ?></span>
                            <div>
                                <h2><?= htmlspecialchars($cropName, ENT_QUOTES, 'UTF-8'); ?></h2>
                                <span class="listing-id">Listing #<?= $item->id; ?></span>
                            </div>
                        </div>
                        <span class="badge <?= $sc; ?>"><?= htmlspecialchars(ucfirst($statusText), ENT_QUOTES, 'UTF-8'); ?></span>
                    </div>

                    <div><span class="tag">Grade: <?= htmlspecialchars($grade, ENT_QUOTES, 'UTF-8'); ?></span></div>

                    <dl class="metrics">
                        <div class="metric"><dt>Quantity</dt><dd><?= number_format($qty, 2); ?> kg</dd></div>
                        <div class="metric"><dt>Asking rate</dt><dd>PHP <?= number_format($price, 2); ?>/kg</dd></div>
                        <div class="metric total"><dt>Total lot value</dt><dd>PHP <?= number_format($tot, 2); ?></dd></div>
                    </dl>

                    <a class="bids-link" href="review_bids.php?listing_id=<?= $item->id; ?>">
                        <span>Private bids received</span>
                        <span class="bids-count <?= $bidCount === 0 ? 'zero' : ''; ?>"><?= $bidCount; ?></span>
                    </a>

                    <div class="card-actions">
                        <form method="POST" action="my_listings.php">
                            <input type="hidden" name="action" value="toggle_status">
                            <input type="hidden" name="listing_id" value="<?= $item->id; ?>">
                            <button type="submit" class="btn btn-sm <?= $isLive ? 'btn-secondary' : 'btn-primary'; ?>">
                                <?= $isLive ? 'Pause listing' : 'Relist listing'; ?>
                            </button>
                        </form>
                        <a class="btn btn-sm btn-ghost" href="review_bids.php?listing_id=<?= $item->id; ?>">Review bids</a>
                    </div>

                    <details class="edit">
                        <summary>Edit price, quantity or status <?= $icons['chev']; ?></summary>
                        <form class="edit-form" method="POST" action="my_listings.php">
                            <input type="hidden" name="action" value="update_listing">
                            <input type="hidden" name="listing_id" value="<?= $item->id; ?>">

                            <div class="field">
                                <label for="price-<?= $item->id; ?>">Price per kg (PHP)</label>
                                <input id="price-<?= $item->id; ?>" type="number" name="asking_price_per_kg" step="0.01" min="1" value="<?= $price; ?>" inputmode="decimal" required>
                            </div>
                            <div class="field">
                                <label for="qty-<?= $item->id; ?>">Quantity (kg)</label>
                                <input id="qty-<?= $item->id; ?>" type="number" name="quantity_kg" step="0.01" min="1" value="<?= $qty; ?>" inputmode="decimal" required>
                            </div>
                            <div class="field full">
                                <label for="status-<?= $item->id; ?>">Status</label>
                                <select id="status-<?= $item->id; ?>" name="status">
                                    <option value="available" <?= $item->status === 'available' ? 'selected' : ''; ?>>Available</option>
                                    <option value="paused" <?= $item->status === 'paused' ? 'selected' : ''; ?>>Paused</option>
                                    <option value="completed" <?= $item->status === 'completed' ? 'selected' : ''; ?>>Completed</option>
                                </select>
                            </div>
                            <button type="submit" class="btn btn-primary">Save changes</button>
                        </form>
                    </details>
                </article>
            <?php endforeach; ?>
        </section>
    <?php endif; ?>

    <nav class="quick-links" aria-label="Related pages">
        <a class="btn btn-ghost btn-sm" href="review_bids.php">Review private bids with net profit</a>
        <a class="btn btn-ghost btn-sm" href="inventory.php">Inventory stockpile</a>
        <a class="btn btn-ghost btn-sm" href="index.php">Back to seller dashboard</a>
    </nav>
</main>

<footer class="footer">
    <div class="footer-inner">
        <span><strong>CropDirect</strong> Listing Management</span>
        <span>&copy; <?= date('Y'); ?> CropDirect. All rights reserved.</span>
    </div>
</footer>

</body>
</html>