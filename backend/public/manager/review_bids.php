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
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>CropDirect - Review Private Bids &amp; True Net Profit Comparison</title>
    <link rel="preconnect" href="https://fonts.googleapis.com">
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
    <link href="https://fonts.googleapis.com/css2?family=Bricolage+Grotesque:wght@600;700;800&family=DM+Sans:wght@400;500;700&display=swap" rel="stylesheet">
    <style>
        /* Same top action bar used on my_listings.php and cycle_details.php */
        .page-navigation-bar {
            display: flex;
            gap: 10px;
            align-items: center;
            flex-wrap: wrap;
            margin-bottom: 24px;
        }

        /* Everything below is scoped to .rb and uses an rb- prefix, so it
           cannot clash with the global stylesheet that render_nav() loads. */
        .rb {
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
        .rb *, .rb *::before, .rb *::after { box-sizing: border-box; }
        .rb h2, .rb h3 { font-family: var(--font-head); color: var(--teal); line-height: 1.15; margin: 0; }
        .rb :focus-visible { outline: 3px solid var(--teal); outline-offset: 2px; border-radius: 6px; }

        /* Buttons */
        .rb-btn {
            display: inline-flex; align-items: center; justify-content: center; gap: .5rem;
            min-height: 44px; padding: .6rem 1.15rem;
            border: 2px solid transparent; border-radius: 12px;
            font: 700 .95rem/1.2 var(--font-body); text-align: center;
            text-decoration: none; cursor: pointer;
            transition: background .15s, color .15s, transform .1s;
        }
        .rb-btn:active { transform: translateY(1px); }
        .rb-btn-primary { background: var(--amber); color: var(--teal); box-shadow: 0 4px 0 rgba(11, 60, 73, .18); }
        .rb-btn-secondary { background: var(--tangerine); color: var(--jet); }
        .rb-btn-ghost { background: transparent; color: var(--teal); border-color: var(--teal); }
        .rb-btn-sm { min-height: 40px; padding: .5rem .9rem; font-size: .88rem; border-radius: 10px; }
        @media (hover: hover) {
            .rb-btn-primary:hover { background: var(--tangerine); color: var(--jet); }
            .rb-btn-secondary:hover { background: var(--amber); }
            .rb-btn-ghost:hover { background: var(--teal); color: var(--ivory); }
        }

        /* Filter */
        .rb-filter {
            background: var(--frozen); border-radius: var(--radius);
            padding: 1rem 1.1rem; margin: 0 0 1.25rem;
            display: flex; align-items: flex-end; gap: .8rem; flex-wrap: wrap;
        }
        .rb-filter .rb-field { flex: 1 1 320px; }
        .rb-field { display: flex; flex-direction: column; gap: .3rem; min-width: 0; }
        .rb-field label { font-size: .85rem; font-weight: 700; color: var(--teal); margin: 0; }
        .rb-field select {
            width: 100%; min-height: 44px; padding: .55rem .75rem; margin: 0;
            font: 500 1rem var(--font-body); color: var(--jet);
            background: #fff; border: 2px solid rgba(11, 60, 73, .2); border-radius: 10px;
            text-overflow: ellipsis;
        }
        @media (hover: hover) { .rb-field select:hover { border-color: var(--verdigris); } }
        .rb-field select:focus { outline: none; border-color: var(--teal); box-shadow: 0 0 0 3px rgba(255, 182, 39, .6); }

        /* Summary */
        .rb-summary { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: .9rem; margin-bottom: 1.75rem; }
        .rb-stat {
            background: var(--frozen); border-radius: var(--radius);
            padding: 1rem 1.1rem; display: flex; align-items: center; gap: .85rem; min-width: 0;
        }
        .rb-stat-icon {
            flex: none; width: 42px; height: 42px; display: grid; place-items: center;
            background: var(--ivory); color: var(--verdigris); border-radius: 12px;
        }
        .rb-stat.warn .rb-stat-icon { color: var(--pink); }
        .rb-stat-value { font: 800 1.35rem/1.1 var(--font-head); color: var(--teal); overflow-wrap: anywhere; }
        .rb-stat-label { font-size: .85rem; color: var(--jet-70); }

        /* Cards */
        .rb-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 1.25rem; }
        .rb-card {
            background: var(--frozen); border-radius: var(--radius); box-shadow: var(--shadow);
            padding: 1.25rem; display: flex; flex-direction: column; gap: 1rem;
            border-top: 6px solid var(--amber); min-width: 0; margin: 0;
        }
        .rb-card.st-accepted { border-top-color: var(--verdigris); }
        .rb-card.st-rejected { border-top-color: var(--pink); }

        .rb-card-head { display: flex; justify-content: space-between; align-items: flex-start; gap: .75rem; }
        .rb-crop { display: flex; align-items: center; gap: .7rem; min-width: 0; }
        .rb-crop-icon {
            flex: none; width: 46px; height: 46px; display: grid; place-items: center;
            border-radius: 14px; background: var(--ivory); color: var(--verdigris);
        }
        .rb-crop h2 { font-size: 1.3rem; overflow-wrap: anywhere; }
        .rb-sub { font-size: .85rem; color: var(--jet-70); }

        .rb-badge {
            display: inline-flex; align-items: center; gap: .4rem;
            padding: .3rem .7rem; border-radius: 999px;
            font-size: .8rem; font-weight: 700;
            background: var(--ivory); color: var(--teal); white-space: nowrap;
        }
        .rb-badge::before { content: ""; width: 8px; height: 8px; border-radius: 50%; background: var(--amber); }
        .rb-badge.st-accepted::before { background: var(--verdigris); }
        .rb-badge.st-rejected::before { background: var(--pink); }

        .rb-buyer-row {
            display: flex; align-items: center; justify-content: space-between; gap: .5rem .75rem; flex-wrap: wrap;
            padding-bottom: .9rem; border-bottom: 1px solid var(--line);
        }
        .rb-buyer { font-weight: 700; color: var(--jet); overflow-wrap: anywhere; }
        .rb-tag {
            display: inline-block; padding: .2rem .6rem; border-radius: 8px;
            background: var(--pink); color: var(--jet); font-size: .8rem; font-weight: 700;
        }

        .rb-metrics { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: .6rem; margin: 0; }
        .rb-metric { background: var(--ivory); border-radius: 12px; padding: .65rem .8rem; min-width: 0; }
        .rb-metric dt { font-size: .8rem; color: var(--jet-70); margin: 0 0 .15rem; }
        .rb-metric dd { margin: 0; font: 700 1.05rem/1.25 var(--font-head); color: var(--teal); overflow-wrap: anywhere; }
        .rb-metric dd small { display: block; margin-top: .1rem; font: 500 .78rem/1.3 var(--font-body); color: var(--jet-70); }
        .rb-metric.bid { outline: 2px solid var(--amber); }
        .rb-metric.bid dd { color: var(--jet); }

        .rb-profit {
            border-radius: 14px; padding: 1rem 1.1rem;
            background: var(--teal); color: var(--ivory);
            display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: .75rem;
        }
        .rb-profit.is-loss { background: var(--pink); color: var(--jet); }
        .rb-profit .p-label { font-size: .8rem; opacity: .9; }
        .rb-profit .p-value { font: 800 1.15rem/1.2 var(--font-head); color: var(--amber); overflow-wrap: anywhere; }
        .rb-profit.is-loss .p-value { color: var(--jet); }
        .rb-profit .p-note {
            grid-column: 1 / -1; padding-top: .7rem; border-top: 1px solid rgba(30, 42, 46, .25);
            font-size: .85rem; font-weight: 700; display: flex; align-items: flex-start; gap: .5rem;
        }
        .rb-profit .p-note svg { flex: none; width: 18px; height: 18px; }

        .rb-actions { display: flex; gap: .6rem; flex-wrap: wrap; align-items: center; margin-top: auto; }
        .rb-actions form { margin: 0; }
        .rb-decision { font-weight: 700; color: var(--teal); }

        .rb-empty { background: var(--frozen); border-radius: var(--radius); padding: 3rem 1.5rem; text-align: center; }
        .rb-empty .rb-stat-icon { margin: 0 auto 1rem; width: 60px; height: 60px; }
        .rb-empty h2 { font-size: 1.5rem; margin-bottom: .5rem; }
        .rb-empty p { margin: 0 auto 1.25rem; max-width: 42ch; color: var(--jet-70); }

        /* Responsive */
        @media (max-width: 1023px) {
            .rb-summary { grid-template-columns: repeat(2, minmax(0, 1fr)); }
        }
        @media (max-width: 760px) {
            .rb-grid { grid-template-columns: 1fr; }
        }
        @media (max-width: 640px) {
            .rb-summary { gap: .6rem; }
            .rb-stat { padding: .8rem; flex-direction: column; align-items: flex-start; gap: .5rem; }
            .rb-card { padding: 1rem; }
            .rb-card-head { flex-wrap: wrap; }
            .rb-profit { grid-template-columns: 1fr 1fr; }
            .rb-profit > div:first-child { grid-column: 1 / -1; }
            .rb-actions, .rb-actions form { width: 100%; }
            .rb-actions .rb-btn, .rb-filter .rb-btn { width: 100%; }
        }
        @media (prefers-reduced-motion: reduce) {
            .rb * { transition: none !important; }
        }
    </style>
</head>
<body>
    <?php render_nav('../'); ?>

    <div class="dashboard-header">
        <h1>Review private bids</h1>
        <p class="subtitle">Compare each buyer's bid with your cost of production (Puhunan) per kilogram. See your true net margin and return before you accept.</p>
    </div>

    <!-- Navigation Bar (same pattern as my_listings.php) -->
    <div class="page-navigation-bar">
        <a href="index.php" class="btn-sm secondary">&larr; Back to Seller Dashboard</a>
        <a href="my_listings.php" class="btn-sm">My Listings</a>
        <a href="inventory.php" class="btn-sm">Inventory Stockpile</a>
    </div>

    <div class="rb">
        <form class="rb-filter" method="GET" action="review_bids.php">
            <div class="rb-field">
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
            <button type="submit" class="rb-btn rb-btn-primary">Apply filter</button>
        </form>

        <?php if (!$offers->isEmpty()): ?>
            <section class="rb-summary" aria-label="Bid summary">
                <div class="rb-stat">
                    <span class="rb-stat-icon"><?= $icons['bid']; ?></span>
                    <div><div class="rb-stat-value"><?= $offers->count(); ?></div><div class="rb-stat-label">Bids shown</div></div>
                </div>
                <div class="rb-stat">
                    <span class="rb-stat-icon"><?= $icons['clock']; ?></span>
                    <div><div class="rb-stat-value"><?= $pendingCount; ?></div><div class="rb-stat-label">Waiting for your decision</div></div>
                </div>
                <div class="rb-stat">
                    <span class="rb-stat-icon"><?= $icons['coin']; ?></span>
                    <div><div class="rb-stat-value">PHP <?= number_format($highestBid, 2); ?></div><div class="rb-stat-label">Highest bid per kg</div></div>
                </div>
                <div class="rb-stat <?= $lossCount > 0 ? 'warn' : ''; ?>">
                    <span class="rb-stat-icon"><?= $icons['warn']; ?></span>
                    <div><div class="rb-stat-value"><?= $lossCount; ?></div><div class="rb-stat-label">Bids below your cost</div></div>
                </div>
            </section>
        <?php endif; ?>

        <?php if ($offers->isEmpty()): ?>
            <section class="rb-empty">
                <span class="rb-stat-icon"><?= $icons['bid']; ?></span>
                <h2>No bids yet</h2>
                <p>No buyers have sent a private bid for this selection. Check back soon, or adjust your asking price on your listings.</p>
                <a class="rb-btn rb-btn-primary" href="my_listings.php">Go to my listings</a>
            </section>
        <?php else: ?>
            <section class="rb-grid" aria-label="Incoming bids">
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

                        // Bid compared with your asking rate
                        $vsAskingPct = ($asking > 0) ? round((($offered - $asking) / $asking) * 100, 1) : 0;
                        if ($vsAskingPct > 0) {
                            $vsAskingText = "{$vsAskingPct}% above your asking rate";
                        } elseif ($vsAskingPct < 0) {
                            $vsAskingText = abs($vsAskingPct) . "% below your asking rate";
                        } else {
                            $vsAskingText = "Matches your asking rate";
                        }
                    ?>
                    <article class="rb-card <?= $stClass; ?>">
                        <div class="rb-card-head">
                            <div class="rb-crop">
                                <span class="rb-crop-icon"><?= $icons['leaf']; ?></span>
                                <div>
                                    <h2><?= htmlspecialchars($cropName, ENT_QUOTES, 'UTF-8'); ?></h2>
                                    <span class="rb-sub">Offer #<?= $offer->id; ?> &middot; Lot #<?= $stock->id; ?></span>
                                </div>
                            </div>
                            <span class="rb-badge <?= $stClass; ?>"><?= htmlspecialchars(ucfirst($status), ENT_QUOTES, 'UTF-8'); ?></span>
                        </div>

                        <div class="rb-buyer-row">
                            <span class="rb-buyer">From <?= htmlspecialchars($buyerName, ENT_QUOTES, 'UTF-8'); ?></span>
                            <?php if ($isLoss): ?><span class="rb-tag">Below cost</span><?php endif; ?>
                        </div>

                        <dl class="rb-metrics">
                            <div class="rb-metric"><dt>Lot quantity</dt><dd><?= number_format($qty, 2); ?> kg</dd></div>
                            <div class="rb-metric"><dt>Your cost (Puhunan)/kg</dt><dd>PHP <?= number_format($unitCost, 2); ?></dd></div>
                            <div class="rb-metric"><dt>Your asking rate/kg</dt><dd>PHP <?= number_format($asking, 2); ?></dd></div>
                            <div class="rb-metric bid"><dt>Buyer's bid/kg</dt><dd>PHP <?= number_format($offered, 2); ?><small><?= htmlspecialchars($vsAskingText, ENT_QUOTES, 'UTF-8'); ?></small></dd></div>
                        </dl>

                        <div class="rb-profit <?= $isLoss ? 'is-loss' : ''; ?>">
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
                                <div class="p-note"><?= $icons['warn']; ?> <span>This bid is lower than your cost, so you would lose money.</span></div>
                            <?php endif; ?>
                        </div>

                        <div class="rb-actions">
                            <?php if ($status === 'pending'): ?>
                                <form method="POST" action="review_bids.php">
                                    <input type="hidden" name="action" value="accept_bid">
                                    <input type="hidden" name="offer_id" value="<?= $offer->id; ?>">
                                    <button type="submit" class="rb-btn rb-btn-primary" onclick="return confirm('Accept this bid of PHP <?= number_format($offered, 2); ?>/kg? This will create a binding trade contract.');">Accept bid</button>
                                </form>
                                <form method="POST" action="review_bids.php">
                                    <input type="hidden" name="action" value="reject_bid">
                                    <input type="hidden" name="offer_id" value="<?= $offer->id; ?>">
                                    <button type="submit" class="rb-btn rb-btn-ghost" onclick="return confirm('Decline this bid proposal?');">Reject bid</button>
                                </form>
                            <?php elseif ($status === 'accepted'): ?>
                                <span class="rb-decision">Bid accepted</span>
                                <?php if ($deal): ?>
                                    <a class="rb-btn rb-btn-sm rb-btn-secondary" href="../deal.php?id=<?= $deal->id; ?>">View contract deal #<?= $deal->id; ?></a>
                                <?php endif; ?>
                            <?php else: ?>
                                <span class="rb-decision">Bid rejected</span>
                            <?php endif; ?>
                        </div>
                    </article>
                <?php endforeach; ?>
            </section>
        <?php endif; ?>
    </div>

    <footer class="site-footer">
        <p><small>&copy; <?= date('Y'); ?> CropDirect Bid Management</small></p>
    </footer>
    </main></div>
</body>
</html>