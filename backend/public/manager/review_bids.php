<?php
require_once __DIR__ . '/../init.php';

use App\Models\Offer;
use App\Models\Listing;
use App\Models\Deal;

$user = require_role(['manager'], '../');
$listingIdFilter = isset($_GET['listing_id']) ? (int)$_GET['listing_id'] : 0;

// Handle Bid Decision (Accept / Reject)
if (($_SERVER['REQUEST_METHOD'] ?? 'GET') === 'POST' && isset($_POST['action'])) {
    $offerId = (int)($_POST['offer_id'] ?? 0);
    $offer = Offer::where('id', $offerId)->whereHas('listing.stock.cycle', function ($q) use ($user) {
        $q->where('farmer_id', $user->id);
    })->with(['listing.stock.cycle.crop'])->first();

    if (!$offer) {
        set_flash('error', "Invalid offer or unauthorized action.");
    } else {
        if ($_POST['action'] === 'accept_bid') {
            $offer->status = 'accepted';
            $offer->save();

            // Create Deal record if not already created
            $deal = Deal::firstOrCreate(
                ['offer_id' => $offer->id],
                [
                    'agreed_price_per_kg' => $offer->offered_price_per_kg,
                    'agree_price_per_kg' => $offer->offered_price_per_kg,
                    'delivery_date' => date('Y-m-d', strtotime('+5 days')),
                    'status' => 'confirmed',
                ]
            );

            $cName = $offer->listing->stock->cycle->crop->crop_name ?? 'Crop';
            set_flash('success', "Offer #{$offer->id} for {$cName} accepted! Contract Deal #{$deal->id} has been created.");
            header("Location: ../deal.php?id={$deal->id}");
            exit;
        } elseif ($_POST['action'] === 'reject_bid') {
            $offer->status = 'rejected';
            $offer->save();
            set_flash('success', "Offer #{$offer->id} was rejected.");
        }
    }
    header("Location: review_bids.php" . ($listingIdFilter ? "?listing_id={$listingIdFilter}" : ''));
    exit;
}

$listings = Listing::whereHas('stock.cycle', function ($q) use ($user) {
        $q->where('farmer_id', $user->id);
    })->with('stock.cycle.crop')->get();

$offersQuery = Offer::whereHas('listing.stock.cycle', function ($q) use ($user) {
        $q->where('farmer_id', $user->id);
    })
    ->with([
        'buyer',
        'listing.stock.cycle.crop',
        'deals'
    ])
    ->orderBy('id', 'desc');

if ($listingIdFilter > 0) {
    $offersQuery->where('listing_id', $listingIdFilter);
}

$offers = $offersQuery->get();

// Header summary figures
$pendingCount = 0;
$lossCount = 0;
$highestBid = 0.0;
foreach ($offers as $o) {
    $st = strtolower($o->status ?? 'pending');
    if ($st === 'pending') $pendingCount++;
    $lst = $o->listing; $stk = $lst->stock; $cyc = $stk->cycle;
    $harv = (float)$stk->quantity_harvested_kg;
    $uc = ($harv > 0) ? ((float)$cyc->total_puhunan / $harv) : ((float)$cyc->total_puhunan / max(1, (float)$lst->quantity_kg));
    if ((float)$o->offered_price_per_kg - $uc < 0) $lossCount++;
    $highestBid = max($highestBid, (float)$o->offered_price_per_kg);
}

$icons = [
    'leaf'  => '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M11 20A7 7 0 0 1 9.8 6.1C15.5 5 17 4.5 19 2c1 2 2 4.2 2 8 0 5.5-4.8 10-10 10Z"/><path d="M2 21c0-3 1.9-5.5 6-7"/></svg>',
    'bid'   => '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>',
    'clock' => '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>',
    'coin'  => '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M14.5 9a2.5 2.5 0 0 0-2.5-1.5c-1.4 0-2.5.8-2.5 2s1 1.7 2.5 2 2.5.8 2.5 2-1.1 2-2.5 2A2.7 2.7 0 0 1 9.5 14.5M12 6v1.5M12 16.5V18"/></svg>',
    'warn'  => '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/><path d="M12 9v4M12 17h.01"/></svg>',
];
?>
<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>CropDirect - Review Private Bids &amp; True Net Profit Comparison</title>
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
        main { width: 100%; max-width: 1180px; margin: 0 auto; padding: 2rem 1.25rem 3rem; flex: 1; }

        .page-head { margin-bottom: 1.5rem; }
        .page-head h1 { font-size: clamp(1.8rem, 4vw, 2.6rem); font-weight: 800; letter-spacing: -.02em; }
        .page-head p { margin: .6rem 0 0; max-width: 66ch; color: var(--jet-70); }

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

        /* ---------- Filter bar ---------- */
        .filter {
            background: var(--frozen);
            border-radius: var(--radius);
            padding: 1rem 1.1rem;
            margin-bottom: 1.25rem;
            display: flex;
            align-items: flex-end;
            gap: .8rem;
            flex-wrap: wrap;
        }
        .filter .field { flex: 1 1 320px; }
        .field { display: flex; flex-direction: column; gap: .3rem; min-width: 0; }
        .field label { font-size: .82rem; font-weight: 700; color: var(--teal); }
        .field select {
            width: 100%; min-height: 44px; padding: .55rem .75rem;
            font: 500 1rem var(--font-body); color: var(--jet);
            background: #fff; border: 2px solid rgba(11, 60, 73, .2); border-radius: 10px;
        }
        .field select:hover { border-color: var(--verdigris); }
        .field select:focus { outline: none; border-color: var(--teal); box-shadow: 0 0 0 3px rgba(255, 182, 39, .6); }

        /* ---------- Summary strip ---------- */
        .summary { display: grid; grid-template-columns: repeat(4, 1fr); gap: .9rem; margin-bottom: 2rem; }
        .stat { background: var(--frozen); border-radius: var(--radius); padding: 1rem 1.1rem; display: flex; align-items: center; gap: .85rem; }
        .stat-icon { flex: none; width: 42px; height: 42px; display: grid; place-items: center; background: var(--ivory); color: var(--verdigris); border-radius: 12px; }
        .stat.warn .stat-icon { color: var(--pink); }
        .stat-value { font: 800 1.35rem/1.1 var(--font-head); color: var(--teal); }
        .stat-label { font-size: .85rem; color: var(--jet-70); }

        /* ---------- Bid cards ---------- */
        .bids { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 1.25rem; }
        .card {
            background: var(--frozen);
            border-radius: var(--radius);
            box-shadow: var(--shadow);
            padding: 1.25rem;
            display: flex;
            flex-direction: column;
            gap: 1rem;
            border-top: 6px solid var(--amber);
        }
        .card.st-accepted { border-top-color: var(--verdigris); }
        .card.st-rejected { border-top-color: var(--pink); }

        .card-head { display: flex; justify-content: space-between; align-items: flex-start; gap: .75rem; }
        .crop-title { display: flex; align-items: center; gap: .7rem; min-width: 0; }
        .crop-icon { flex: none; width: 46px; height: 46px; display: grid; place-items: center; border-radius: 14px; background: var(--ivory); color: var(--verdigris); }
        .crop-title h2 { font-size: 1.25rem; overflow-wrap: anywhere; }
        .sub { font-size: .84rem; color: var(--jet-70); }

        .badge { display: inline-flex; align-items: center; gap: .4rem; padding: .3rem .7rem; border-radius: 999px; font-size: .78rem; font-weight: 700; background: var(--ivory); color: var(--teal); white-space: nowrap; }
        .badge::before { content: ""; width: 8px; height: 8px; border-radius: 50%; background: var(--amber); }
        .badge.st-accepted::before { background: var(--verdigris); }
        .badge.st-rejected::before { background: var(--pink); }

        .buyer-row { display: flex; align-items: center; justify-content: space-between; gap: .75rem; flex-wrap: wrap; }
        .buyer { font-weight: 700; color: var(--jet); overflow-wrap: anywhere; }
        .tag { display: inline-block; padding: .2rem .6rem; border-radius: 8px; background: var(--pink); color: var(--jet); font-size: .78rem; font-weight: 700; }

        .metrics { display: grid; grid-template-columns: repeat(2, 1fr); gap: .6rem; margin: 0; }
        .metric { background: var(--ivory); border-radius: 12px; padding: .65rem .75rem; min-width: 0; }
        .metric dt { font-size: .76rem; color: var(--jet-70); margin: 0 0 .15rem; }
        .metric dd { margin: 0; font: 700 1.02rem/1.25 var(--font-head); color: var(--teal); overflow-wrap: anywhere; }
        .metric.bid { outline: 2px solid var(--amber); }
        .metric.bid dd { color: var(--jet); }

        /* Profit panel */
        .profit {
            border-radius: 14px;
            padding: 1rem 1.1rem;
            background: var(--teal);
            color: var(--ivory);
            display: grid;
            grid-template-columns: repeat(3, 1fr);
            gap: .75rem;
        }
        .profit.is-loss { background: var(--pink); color: var(--jet); }
        .profit .p-label { font-size: .76rem; opacity: .85; }
        .profit .p-value { font: 800 1.15rem/1.2 var(--font-head); color: var(--amber); overflow-wrap: anywhere; }
        .profit.is-loss .p-value { color: var(--jet); }
        .profit .p-note { grid-column: 1 / -1; font-size: .82rem; font-weight: 700; display: flex; align-items: center; gap: .4rem; }

        .card-actions { display: flex; gap: .6rem; flex-wrap: wrap; align-items: center; margin-top: auto; }
        .card-actions form { margin: 0; }
        .decision { font-weight: 700; color: var(--teal); }

        /* ---------- Empty state ---------- */
        .empty { background: var(--frozen); border-radius: var(--radius); padding: 3rem 1.5rem; text-align: center; }
        .empty .stat-icon { margin: 0 auto 1rem; width: 60px; height: 60px; }
        .empty h2 { font-size: 1.5rem; margin-bottom: .5rem; }
        .empty p { margin: 0 auto 1.25rem; max-width: 42ch; color: var(--jet-70); }

        .quick-links { margin-top: 2.25rem; display: flex; flex-wrap: wrap; gap: .6rem; }

        /* ---------- Footer ---------- */
        .footer { background: var(--jet); color: rgba(255, 244, 224, .78); font-size: .9rem; }
        .footer-inner { max-width: 1180px; margin: 0 auto; padding: 1.4rem 1.25rem; display: flex; justify-content: space-between; flex-wrap: wrap; gap: .5rem 1rem; }
        .footer strong { color: var(--amber); font-family: var(--font-head); }

        /* ---------- Responsive ---------- */
        @media (max-width: 980px) { .summary { grid-template-columns: repeat(2, 1fr); } }
        @media (max-width: 760px) {
            .bids { grid-template-columns: 1fr; }
        }
        @media (max-width: 480px) {
            main { padding-top: 1.5rem; }
            .summary { gap: .6rem; }
            .stat { padding: .8rem; flex-direction: column; align-items: flex-start; gap: .5rem; }
            .profit { grid-template-columns: 1fr 1fr; }
            .profit > div:first-child { grid-column: 1 / -1; }
            .card-actions form, .card-actions .btn, .filter .btn, .quick-links .btn { width: 100%; }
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
        <h1>Review private bids</h1>
        <p>Compare each buyer's bid with your cost of production (Puhunan) per kilogram. See your true net margin and return before you accept.</p>
    </div>

    <form class="filter" method="GET" action="review_bids.php">
        <div class="field">
            <label for="filter_listing">Filter by listing</label>
            <select id="filter_listing" name="listing_id" onchange="this.form.submit();">
                <option value="0">All listings</option>
                <?php foreach ($listings as $l): ?>
                    <option value="<?= $l->id; ?>" <?= $listingIdFilter === $l->id ? 'selected' : ''; ?>>
                        Listing #<?= $l->id; ?>: <?= htmlspecialchars($l->stock->cycle->crop->crop_name ?? 'Crop', ENT_QUOTES, 'UTF-8'); ?> (<?= number_format((float)$l->quantity_kg, 2); ?> kg @ PHP <?= number_format((float)$l->asking_price_per_kg, 2); ?>/kg)
                    </option>
                <?php endforeach; ?>
            </select>
        </div>
        <button type="submit" class="btn btn-primary">Apply filter</button>
    </form>

    <?php if (!$offers->isEmpty()): ?>
        <section class="summary" aria-label="Bid summary">
            <div class="stat">
                <span class="stat-icon"><?= $icons['bid']; ?></span>
                <div><div class="stat-value"><?= $offers->count(); ?></div><div class="stat-label">Bids shown</div></div>
            </div>
            <div class="stat">
                <span class="stat-icon"><?= $icons['clock']; ?></span>
                <div><div class="stat-value"><?= $pendingCount; ?></div><div class="stat-label">Waiting for your decision</div></div>
            </div>
            <div class="stat">
                <span class="stat-icon"><?= $icons['coin']; ?></span>
                <div><div class="stat-value">PHP <?= number_format($highestBid, 2); ?></div><div class="stat-label">Highest bid per kg</div></div>
            </div>
            <div class="stat <?= $lossCount > 0 ? 'warn' : ''; ?>">
                <span class="stat-icon"><?= $icons['warn']; ?></span>
                <div><div class="stat-value"><?= $lossCount; ?></div><div class="stat-label">Bids below your cost</div></div>
            </div>
        </section>
    <?php endif; ?>

    <?php if ($offers->isEmpty()): ?>
        <section class="empty">
            <span class="stat-icon"><?= $icons['bid']; ?></span>
            <h2>No bids yet</h2>
            <p>No buyers have sent a private bid for this selection. Check back soon, or adjust your asking price on your listings.</p>
            <a class="btn btn-primary" href="my_listings.php">Go to my listings</a>
        </section>
    <?php else: ?>
        <section class="bids" aria-label="Incoming bids">
            <?php foreach ($offers as $offer): ?>
                <?php
                    $listing = $offer->listing;
                    $stock = $listing->stock;
                    $cycle = $stock->cycle;
                    $cropName = $cycle->crop->crop_name ?? 'Crop';
                    $buyerName = $offer->buyer->full_name ?? 'Bidder';
                    $qty = (float)$listing->quantity_kg;
                    $asking = (float)$listing->asking_price_per_kg;
                    $offered = (float)$offer->offered_price_per_kg;

                    // Calculate unit cost / puhunan per kg
                    $totalHarvested = (float)$stock->quantity_harvested_kg;
                    $totalPuhunan = (float)$cycle->total_puhunan;
                    $unitCost = ($totalHarvested > 0) ? ($totalPuhunan / $totalHarvested) : ($totalPuhunan / max(1, $qty));

                    $netMarginPerKg = $offered - $unitCost;
                    $totalNetProfit = $netMarginPerKg * $qty;
                    $roiPercentage = ($unitCost > 0) ? round(($netMarginPerKg / $unitCost) * 100, 1) : 0;
                    $deal = $offer->deals->first();
                    $status = strtolower($offer->status ?? 'pending');
                    $isLoss = $netMarginPerKg < 0;
                    $stClass = in_array($status, ['accepted', 'rejected'], true) ? "st-{$status}" : 'st-pending';
                ?>
                <article class="card <?= $stClass; ?>">
                    <div class="card-head">
                        <div class="crop-title">
                            <span class="crop-icon"><?= $icons['leaf']; ?></span>
                            <div>
                                <h2><?= htmlspecialchars($cropName, ENT_QUOTES, 'UTF-8'); ?></h2>
                                <span class="sub">Offer #<?= $offer->id; ?> &middot; Lot #<?= $stock->id; ?></span>
                            </div>
                        </div>
                        <span class="badge <?= $stClass; ?>"><?= htmlspecialchars(ucfirst($status), ENT_QUOTES, 'UTF-8'); ?></span>
                    </div>

                    <div class="buyer-row">
                        <span class="buyer">From <?= htmlspecialchars($buyerName, ENT_QUOTES, 'UTF-8'); ?></span>
                        <?php if ($isLoss): ?><span class="tag">Below cost</span><?php endif; ?>
                    </div>

                    <dl class="metrics">
                        <div class="metric"><dt>Lot quantity</dt><dd><?= number_format($qty, 2); ?> kg</dd></div>
                        <div class="metric"><dt>Your cost (Puhunan)/kg</dt><dd>PHP <?= number_format($unitCost, 2); ?></dd></div>
                        <div class="metric"><dt>Your asking rate/kg</dt><dd>PHP <?= number_format($asking, 2); ?></dd></div>
                        <div class="metric bid"><dt>Buyer's bid/kg</dt><dd>PHP <?= number_format($offered, 2); ?></dd></div>
                    </dl>

                    <div class="profit <?= $isLoss ? 'is-loss' : ''; ?>">
                        <div>
                            <div class="p-label">Net margin per kg</div>
                            <div class="p-value"><?= $isLoss ? '-' : '+'; ?>PHP <?= number_format(abs($netMarginPerKg), 2); ?></div>
                        </div>
                        <div>
                            <div class="p-label">Total net profit</div>
                            <div class="p-value">PHP <?= number_format($totalNetProfit, 2); ?></div>
                        </div>
                        <div>
                            <div class="p-label">Projected ROI</div>
                            <div class="p-value"><?= $roiPercentage >= 0 ? "+{$roiPercentage}%" : "{$roiPercentage}%"; ?></div>
                        </div>
                        <?php if ($isLoss): ?>
                            <div class="p-note"><?= $icons['warn']; ?> This bid is lower than your cost, so you would lose money.</div>
                        <?php endif; ?>
                    </div>

                    <div class="card-actions">
                        <?php if ($status === 'pending'): ?>
                            <form method="POST" action="review_bids.php">
                                <input type="hidden" name="action" value="accept_bid">
                                <input type="hidden" name="offer_id" value="<?= $offer->id; ?>">
                                <button type="submit" class="btn btn-primary" onclick="return confirm('Accept this bid of PHP <?= number_format($offered, 2); ?>/kg? This will create a binding trade contract.');">Accept bid</button>
                            </form>
                            <form method="POST" action="review_bids.php">
                                <input type="hidden" name="action" value="reject_bid">
                                <input type="hidden" name="offer_id" value="<?= $offer->id; ?>">
                                <button type="submit" class="btn btn-ghost" onclick="return confirm('Decline this bid proposal?');">Reject bid</button>
                            </form>
                        <?php elseif ($status === 'accepted'): ?>
                            <span class="decision">Bid accepted</span>
                            <?php if ($deal): ?>
                                <a class="btn btn-sm btn-secondary" href="../deal.php?id=<?= $deal->id; ?>">View contract deal #<?= $deal->id; ?></a>
                            <?php endif; ?>
                        <?php else: ?>
                            <span class="decision">Bid rejected</span>
                        <?php endif; ?>
                    </div>
                </article>
            <?php endforeach; ?>
        </section>
    <?php endif; ?>

    <nav class="quick-links" aria-label="Related pages">
        <a class="btn btn-ghost btn-sm" href="inventory.php">Check stockpile inventory</a>
        <a class="btn btn-ghost btn-sm" href="my_listings.php">My listings</a>
        <a class="btn btn-ghost btn-sm" href="index.php">Back to seller dashboard</a>
    </nav>
</main>

<footer class="footer">
    <div class="footer-inner">
        <span><strong>CropDirect</strong> Commercial Intelligence</span>
        <span>&copy; <?= date('Y'); ?> CropDirect. All rights reserved.</span>
    </div>
</footer>

</body>
</html>