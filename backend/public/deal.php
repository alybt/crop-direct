<?php
require_once __DIR__ . '/init.php';

use App\Models\Deal;
use App\Models\Adjustment;

$user = require_login('');
$dealId = isset($_GET['id']) ? (int)$_GET['id'] : (isset($_GET['deal_id']) ? (int)$_GET['deal_id'] : 0);

/* ------------------------------------------------------------------
 * POST: cancel deal / propose adjustment
 * ------------------------------------------------------------------ */
if (($_SERVER['REQUEST_METHOD'] ?? 'GET') === 'POST' && isset($_POST['action'])) {
    $postDealId = (int)($_POST['deal_id'] ?? 0);
    $deal = Deal::with(['offer.listing.stock.cycle'])->find($postDealId);

    if (!$deal) {
        set_flash('error', 'Deal not found.');
    } else {
        $farmerId = (int)($deal->offer->listing->stock->cycle->farmer_id ?? 0);
        $buyerId  = (int)($deal->offer->buyer_id ?? 0);
        $isParty  = ((int)$user->id === $buyerId || (int)$user->id === $farmerId || $user->role === 'admin');
        $isOpen   = !in_array(strtolower((string)$deal->status), ['cancelled', 'completed'], true);

        if (!$isParty) {
            set_flash('error', 'Unauthorized: You are not a party in this transaction.');
        } elseif (!$isOpen) {
            set_flash('error', "Deal #{$deal->id} is already closed and can no longer be changed.");
        } elseif ($_POST['action'] === 'cancel_deal') {
            $deal->status = 'cancelled';
            $deal->save();
            set_flash('success', "Deal #{$deal->id} has been cancelled successfully.");
        } elseif ($_POST['action'] === 'add_adjustment') {
            $revisedPrice = (float)($_POST['revised_price'] ?? 0);
            $reason       = trim((string)($_POST['reason'] ?? ''));

            if ($revisedPrice > 0 && $reason !== '') {
                Adjustment::create([
                    'deal_id'        => $deal->id,
                    'original_price' => $deal->agreed_price_per_kg,
                    'revised_price'  => $revisedPrice,
                    'reason'         => $reason,
                ]);
                // NOTE: was "agree_price_per_kg" (typo); the column read everywhere else is "agreed_price_per_kg".
                $deal->agreed_price_per_kg = $revisedPrice;
                $deal->save();
                set_flash('success', 'Negotiation terms updated: revised price of PHP ' . number_format($revisedPrice, 2) . '/kg recorded.');
            } else {
                set_flash('error', 'Please enter a valid revised price and reason for adjustment.');
            }
        }
    }

    header('Location: deal.php' . ($postDealId ? "?id={$postDealId}" : ''));
    exit;
}

/* ------------------------------------------------------------------
 * Data
 * ------------------------------------------------------------------ */
$activeDeal = null;
if ($dealId > 0) {
    $activeDeal = Deal::with([
        'offer.buyer',
        'offer.listing.stock.cycle.crop',
        'offer.listing.stock.cycle.farmer',
        'adjustments',
        'dealInspections',
        'payments',
    ])->find($dealId);

    if ($activeDeal) {
        $farmerId = (int)($activeDeal->offer->listing->stock->cycle->farmer_id ?? 0);
        $buyerId  = (int)($activeDeal->offer->buyer_id ?? 0);
        if ($user->role !== 'admin' && (int)$user->id !== $buyerId && (int)$user->id !== $farmerId) {
            set_flash('error', "Access Denied: You do not have permission to view Deal #{$dealId}.");
            $activeDeal = null;
        }
    } else {
        set_flash('error', "Deal #{$dealId} was not found.");
    }
}

$query = Deal::with([
    'offer.buyer',
    'offer.listing.stock.cycle.crop',
    'offer.listing.stock.cycle.farmer',
    'payments',
])->orderBy('id', 'desc');

if ($user->role !== 'admin') {
    $query->whereHas('offer', function ($q) use ($user) {
        $q->where('buyer_id', $user->id)
          ->orWhereHas('listing.stock.cycle', function ($cq) use ($user) {
              $cq->where('farmer_id', $user->id);
          });
    });
}
$userDeals = $query->get();

// Prefixed so they can never collide with helpers defined in init.php or the framework
// (the old global e() clashes with Laravel/Blade's e() helper).
function dc_status_class(?string $s): string {
    $s = strtolower((string)$s);
    if ($s === 'cancelled') return 'is-cancel';
    if ($s === 'completed') return 'is-done';
    if ($s === 'paused' || $s === 'pending') return 'is-paused';
    return 'is-live';
}
function dc_e($v): string {
    return htmlspecialchars((string)$v, ENT_QUOTES, 'UTF-8');
}
function dc_price($deal): float {
    return (float)($deal->agreed_price_per_kg ?: ($deal->agree_price_per_kg ?? 0));
}

$icons = [
    'leaf'  => '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M11 20A7 7 0 0 1 9.8 6.1C15.5 5 17 4.5 19 2c1 2 2 4.2 2 8 0 5.5-4.8 10-10 10Z"/><path d="M2 21c0-3 1.9-5.5 6-7"/></svg>',
    'coin'  => '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M14.5 9a2.5 2.5 0 0 0-2.5-1.5c-1.4 0-2.5.8-2.5 2s1 1.7 2.5 2 2.5.8 2.5 2-1.1 2-2.5 2A2.7 2.7 0 0 1 9.5 14.5M12 6v1.5M12 16.5V18"/></svg>',
    'check' => '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="m8 12 3 3 5-6"/></svg>',
    'clock' => '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>',
    'cal'   => '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 11h18"/></svg>',
];
?>
<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>CropDirect - Deals &amp; Negotiations</title>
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

        /* Everything below is scoped to .dc and uses a dc- prefix, so it
           cannot clash with the global stylesheet that render_nav() loads. */
        .dc {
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
        .dc *, .dc *::before, .dc *::after { box-sizing: border-box; }
        .dc h2, .dc h3 { font-family: var(--font-head); color: var(--teal); line-height: 1.15; margin: 0; }
        .dc :focus-visible { outline: 3px solid var(--teal); outline-offset: 2px; border-radius: 6px; }

        .dc-section-title { font-size: 1.5rem; margin: 2.25rem 0 1rem; }
        .dc-section-title:first-child { margin-top: 0; }
        .dc-lead { display: flex; align-items: center; justify-content: space-between; gap: 1rem; flex-wrap: wrap; margin-bottom: 1.25rem; }
        .dc-lead p { margin: 0; color: var(--jet-70); max-width: 62ch; }

        /* Buttons */
        .dc-btn {
            display: inline-flex; align-items: center; justify-content: center; gap: .5rem;
            min-height: 44px; padding: .6rem 1.15rem;
            border: 0; border-radius: 12px;
            font: 700 .95rem/1 var(--font-body);
            text-decoration: none; cursor: pointer;
            transition: background .15s, transform .1s;
        }
        .dc-btn:active { transform: translateY(1px); }
        .dc-btn-primary { background: var(--amber); color: var(--teal); box-shadow: 0 4px 0 rgba(11, 60, 73, .18); }
        .dc-btn-ghost { background: transparent; color: var(--teal); border: 2px solid var(--teal); }
        .dc-btn-danger { background: transparent; color: var(--jet); border: 2px solid var(--pink); }
        .dc-btn-sm { min-height: 40px; padding: .5rem .9rem; font-size: .88rem; border-radius: 10px; }
        @media (hover: hover) {
            .dc-btn-primary:hover { background: var(--tangerine); color: var(--jet); }
            .dc-btn-ghost:hover { background: var(--teal); color: var(--ivory); }
            .dc-btn-danger:hover { background: var(--pink); color: var(--jet); }
        }

        /* Summary */
        .dc-summary { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: .9rem; margin-bottom: 1.75rem; }
        .dc-stat {
            background: var(--frozen); border-radius: var(--radius);
            padding: 1rem 1.1rem; display: flex; align-items: center; gap: .85rem; min-width: 0;
        }
        .dc-stat-icon {
            flex: none; width: 42px; height: 42px; display: grid; place-items: center;
            background: var(--ivory); color: var(--verdigris); border-radius: 12px;
        }
        .dc-stat-value { font: 800 1.2rem/1.1 var(--font-head); color: var(--teal); overflow-wrap: anywhere; }
        .dc-stat-label { font-size: .85rem; color: var(--jet-70); }

        /* Cards */
        .dc-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 1.25rem; }
        .dc-grid + .dc-grid { margin-top: 1.25rem; }
        .dc-card {
            background: var(--frozen); border-radius: var(--radius); box-shadow: var(--shadow);
            padding: 1.25rem; display: flex; flex-direction: column; gap: 1rem;
            border-top: 6px solid var(--verdigris); min-width: 0; margin: 0;
        }
        .dc-card.is-paused { border-top-color: var(--tangerine); }
        .dc-card.is-done { border-top-color: var(--teal); }
        .dc-card.is-cancel { border-top-color: var(--pink); }
        .dc-card.plain { border-top-color: var(--amber); }
        .dc-card h3 { font-size: 1.25rem; }
        .dc-card > p { margin: 0; color: var(--jet-70); font-size: .95rem; }

        .dc-card-head { display: flex; justify-content: space-between; align-items: flex-start; gap: .75rem; }
        .dc-crop { display: flex; align-items: center; gap: .7rem; min-width: 0; }
        .dc-crop-icon {
            flex: none; width: 46px; height: 46px; display: grid; place-items: center;
            border-radius: 14px; background: var(--ivory); color: var(--verdigris);
        }
        .dc-crop h2 { font-size: 1.3rem; overflow-wrap: anywhere; }
        .dc-muted { font-size: .82rem; color: var(--jet-70); }
        .dc-line { margin: 0; }

        .dc-badge {
            display: inline-flex; align-items: center; gap: .4rem;
            padding: .3rem .7rem; border-radius: 999px;
            font-size: .78rem; font-weight: 700;
            background: var(--ivory); color: var(--teal); white-space: nowrap;
        }
        .dc-badge::before { content: ""; width: 8px; height: 8px; border-radius: 50%; background: currentColor; }
        .dc-badge.is-live::before { background: var(--verdigris); }
        .dc-badge.is-paused::before { background: var(--tangerine); }
        .dc-badge.is-done::before { background: var(--teal); }
        .dc-badge.is-cancel::before { background: var(--pink); }

        .dc-tag {
            display: inline-block; padding: .2rem .6rem; border-radius: 8px;
            background: var(--pink); color: var(--jet); font-size: .78rem; font-weight: 700;
        }
        .dc-tag.ok { background: var(--verdigris); color: #fff; }
        .dc-tag.warn { background: var(--amber); color: var(--teal); }

        .dc-metrics { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: .6rem; margin: 0; }
        .dc-metrics.two { grid-template-columns: repeat(2, minmax(0, 1fr)); }
        .dc-metrics.one { grid-template-columns: minmax(0, 1fr); }
        .dc-metric { background: var(--ivory); border-radius: 12px; padding: .65rem .75rem; min-width: 0; }
        .dc-metric dt { font-size: .76rem; color: var(--jet-70); margin: 0 0 .15rem; }
        .dc-metric dd { margin: 0; font: 700 1.02rem/1.25 var(--font-head); color: var(--teal); overflow-wrap: anywhere; }
        .dc-metric.total dd { color: var(--jet); }
        .dc-metric small { display: block; font: 500 .78rem var(--font-body); color: var(--jet-70); }

        .dc-actions { display: flex; gap: .6rem; flex-wrap: wrap; align-items: center; margin-top: auto; }
        .dc-actions form { margin: 0; }

        /* Forms */
        .dc-form { display: grid; gap: .8rem; margin: 0; }
        .dc-field { display: flex; flex-direction: column; gap: .3rem; min-width: 0; }
        .dc-field label { font-size: .82rem; font-weight: 700; color: var(--teal); margin: 0; }
        .dc-field input, .dc-field textarea {
            width: 100%; min-height: 44px; padding: .55rem .75rem; margin: 0;
            font: 500 1rem var(--font-body); color: var(--jet);
            background: #fff; border: 2px solid rgba(11, 60, 73, .2); border-radius: 10px;
        }
        .dc-field textarea { resize: vertical; min-height: 96px; }
        @media (hover: hover) { .dc-field input:hover, .dc-field textarea:hover { border-color: var(--verdigris); } }
        .dc-field input:focus, .dc-field textarea:focus { outline: none; border-color: var(--teal); box-shadow: 0 0 0 3px rgba(255, 182, 39, .6); }

        /* Table */
        .dc-table-wrap { overflow-x: auto; background: var(--frozen); border-radius: var(--radius); box-shadow: var(--shadow); }
        .dc-table { width: 100%; border-collapse: collapse; min-width: 520px; margin: 0; }
        .dc-table th { text-align: left; font: 700 .8rem var(--font-body); text-transform: uppercase; letter-spacing: .04em; color: var(--ivory); background: var(--teal); padding: .75rem 1rem; border: 0; }
        .dc-table td { padding: .75rem 1rem; border: 0; border-top: 1px solid var(--line); vertical-align: top; background: transparent; }
        .dc-table tbody tr:nth-child(even) td { background: rgba(255, 244, 224, .55); }

        /* Empty */
        .dc-empty { background: var(--frozen); border-radius: var(--radius); padding: 3rem 1.5rem; text-align: center; }
        .dc-empty .dc-stat-icon { margin: 0 auto 1rem; width: 60px; height: 60px; }
        .dc-empty h2 { font-size: 1.5rem; margin-bottom: .5rem; }
        .dc-empty p { margin: 0 auto; max-width: 42ch; color: var(--jet-70); }

        /* Responsive */
        @media (max-width: 1023px) {
            .dc-summary { grid-template-columns: repeat(2, minmax(0, 1fr)); }
        }
        @media (max-width: 760px) {
            .dc-grid { grid-template-columns: 1fr; }
        }
        @media (max-width: 640px) {
            .dc-summary { gap: .6rem; }
            .dc-stat { padding: .8rem; flex-direction: column; align-items: flex-start; gap: .5rem; }
            .dc-metrics { grid-template-columns: 1fr 1fr; }
            .dc-metric.total { grid-column: 1 / -1; }
            .dc-actions, .dc-actions form { width: 100%; }
            .dc-actions .dc-btn { width: 100%; }
        }
        @media (prefers-reduced-motion: reduce) {
            .dc * { transition: none !important; }
        }
    </style>
</head>
<body>
    <?php render_nav(''); ?>

    <?php if ($activeDeal): ?>
        <?php
            $cropName   = $activeDeal->offer->listing->stock->cycle->crop->crop_name ?? 'Agricultural Crop';
            $buyer      = $activeDeal->offer->buyer;
            $farmer     = $activeDeal->offer->listing->stock->cycle->farmer;
            $quantityKg = (float)($activeDeal->offer->listing->quantity_kg ?? 0);
            $pricePerKg = dc_price($activeDeal);
            $totalValue = $quantityKg * $pricePerKg;
            $totalPaid  = (float)$activeDeal->payments->sum('amount');
            $balanceDue = max(0, $totalValue - $totalPaid);
            $latestAdj  = $activeDeal->adjustments->last();
            $dealStatus = $activeDeal->status ?? 'active';
            $sc         = dc_status_class($dealStatus);
            $isPaidFull = $totalValue > 0 && $totalPaid >= $totalValue;
            $payLabel   = $isPaidFull ? 'Paid in full' : ($totalPaid > 0 ? 'Partially paid' : 'Pending payment');
            $payTag     = $isPaidFull ? 'ok' : ($totalPaid > 0 ? 'warn' : '');
            $isOpen     = !in_array(strtolower((string)$dealStatus), ['cancelled', 'completed'], true);
            $isBuyer    = ((int)$user->id === (int)($buyer->id ?? 0)) || $user->role === 'admin';
        ?>
        <div class="dashboard-header">
            <h1>Deal #<?= (int)$activeDeal->id; ?></h1>
            <p class="subtitle">Contract and negotiation details for <?= dc_e($cropName); ?>. Review the agreed terms, settle payments or propose a revised price.</p>
        </div>

        <div class="page-navigation-bar">
            <a href="deal.php" class="btn-sm secondary">&larr; Back to All Deals</a>
            <a href="payment.php?deal_id=<?= (int)$activeDeal->id; ?>" class="btn-primary-sm">Proceed to Payment</a>
            <a href="receipt.php?deal_id=<?= (int)$activeDeal->id; ?>" class="btn-sm">Receipt &amp; Invoices</a>
            <?php if ($isBuyer): ?>
                <a href="buyer/inspection.php?deal_id=<?= (int)$activeDeal->id; ?>" class="btn-sm">Inspect Goods on Arrival</a>
            <?php endif; ?>
        </div>

        <div class="dc">
            <section class="dc-summary" aria-label="Deal summary">
                <div class="dc-stat">
                    <span class="dc-stat-icon"><?= $icons['coin']; ?></span>
                    <div><div class="dc-stat-value">PHP <?= number_format($totalValue, 2); ?></div><div class="dc-stat-label">Contract value</div></div>
                </div>
                <div class="dc-stat">
                    <span class="dc-stat-icon"><?= $icons['check']; ?></span>
                    <div><div class="dc-stat-value">PHP <?= number_format($totalPaid, 2); ?></div><div class="dc-stat-label">Paid so far</div></div>
                </div>
                <div class="dc-stat">
                    <span class="dc-stat-icon"><?= $icons['clock']; ?></span>
                    <div><div class="dc-stat-value">PHP <?= number_format($balanceDue, 2); ?></div><div class="dc-stat-label">Balance due</div></div>
                </div>
                <div class="dc-stat">
                    <span class="dc-stat-icon"><?= $icons['cal']; ?></span>
                    <div><div class="dc-stat-value"><?= dc_e($activeDeal->delivery_date ?: 'TBD'); ?></div><div class="dc-stat-label">Delivery date</div></div>
                </div>
            </section>

            <section class="dc-grid" aria-label="Deal terms">
                <article class="dc-card <?= $sc; ?>">
                    <div class="dc-card-head">
                        <div class="dc-crop">
                            <span class="dc-crop-icon"><?= $icons['leaf']; ?></span>
                            <div>
                                <h2><?= dc_e($cropName); ?></h2>
                                <span class="dc-muted">Agreed terms &amp; conditions</span>
                            </div>
                        </div>
                        <span class="dc-badge <?= $sc; ?>"><?= dc_e(strtoupper($dealStatus)); ?></span>
                    </div>

                    <div><span class="dc-tag">Grade: <?= dc_e($activeDeal->offer->listing->stock->quality_grade ?? 'Standard'); ?></span></div>

                    <dl class="dc-metrics">
                        <div class="dc-metric"><dt>Volume</dt><dd><?= number_format($quantityKg, 2); ?> kg</dd></div>
                        <div class="dc-metric">
                            <dt>Agreed price</dt>
                            <dd>PHP <?= number_format($pricePerKg, 2); ?>/kg
                                <?php if ($latestAdj): ?>
                                    <small>Original: PHP <?= number_format((float)$latestAdj->original_price, 2); ?></small>
                                <?php endif; ?>
                            </dd>
                        </div>
                        <div class="dc-metric total"><dt>Total value</dt><dd>PHP <?= number_format($totalValue, 2); ?></dd></div>
                    </dl>

                    <dl class="dc-metrics two">
                        <div class="dc-metric">
                            <dt>Transportation</dt>
                            <dd><?= ($activeDeal->offer->listing->is_transportation_avail ?? false) ? 'Handled by producer' : 'Buyer pickup'; ?></dd>
                        </div>
                        <div class="dc-metric">
                            <dt>Payment status</dt>
                            <dd><span class="dc-tag <?= $payTag; ?>"><?= $payLabel; ?></span></dd>
                        </div>
                    </dl>
                </article>

                <article class="dc-card plain">
                    <div>
                        <h3>Parties</h3>
                        <span class="dc-muted">Who is involved in this contract</span>
                    </div>
                    <dl class="dc-metrics one">
                        <div class="dc-metric">
                            <dt>Seller / Operator</dt>
                            <dd><?= dc_e($farmer->full_name ?? 'N/A'); ?><small><?= dc_e($farmer->email ?? ''); ?></small></dd>
                        </div>
                        <div class="dc-metric">
                            <dt>Bidder / Buyer</dt>
                            <dd><?= dc_e($buyer->full_name ?? 'N/A'); ?><small><?= dc_e($buyer->email ?? ''); ?></small></dd>
                        </div>
                    </dl>
                </article>
            </section>

            <?php if ($isOpen): ?>
                <section class="dc-grid" aria-label="Deal actions">
                    <article class="dc-card plain">
                        <h3>Price / terms renegotiation</h3>
                        <p>Buyer and seller can propose a revised price based on logistics or inspection results.</p>
                        <form class="dc-form" method="POST" action="deal.php">
                            <input type="hidden" name="action" value="add_adjustment">
                            <input type="hidden" name="deal_id" value="<?= (int)$activeDeal->id; ?>">
                            <div class="dc-field">
                                <label for="revised_price">Revised price (PHP per kg)</label>
                                <input type="number" id="revised_price" name="revised_price" step="0.01" min="0.01" value="<?= number_format($pricePerKg, 2, '.', ''); ?>" inputmode="decimal" required>
                            </div>
                            <div class="dc-field">
                                <label for="reason">Reason for adjustment</label>
                                <textarea id="reason" name="reason" rows="3" placeholder="e.g. Moisture deduction, arrival volume adjustment, freight compensation" required></textarea>
                            </div>
                            <button type="submit" class="dc-btn dc-btn-primary">Submit renegotiated terms</button>
                        </form>
                    </article>

                    <article class="dc-card is-cancel">
                        <h3>Cancel deal</h3>
                        <p>Either party may cancel this contract if terms or conditions cannot be fulfilled. This action cannot be undone.</p>
                        <div class="dc-actions">
                            <form method="POST" action="deal.php">
                                <input type="hidden" name="action" value="cancel_deal">
                                <input type="hidden" name="deal_id" value="<?= (int)$activeDeal->id; ?>">
                                <button type="submit" class="dc-btn dc-btn-danger" onclick="return confirm('Are you sure you want to cancel Deal #<?= (int)$activeDeal->id; ?>?');">Cancel deal</button>
                            </form>
                        </div>
                    </article>
                </section>
            <?php endif; ?>

            <?php if ($activeDeal->adjustments->isNotEmpty()): ?>
                <h2 class="dc-section-title">Adjustment history</h2>
                <div class="dc-table-wrap">
                    <table class="dc-table">
                        <thead>
                            <tr><th>ID</th><th>Original price</th><th>Revised price</th><th>Reason</th></tr>
                        </thead>
                        <tbody>
                            <?php foreach ($activeDeal->adjustments as $adj): ?>
                                <tr>
                                    <td>#<?= (int)$adj->id; ?></td>
                                    <td>PHP <?= number_format((float)$adj->original_price, 2); ?></td>
                                    <td><strong>PHP <?= number_format((float)$adj->revised_price, 2); ?></strong></td>
                                    <td><?= dc_e($adj->reason ?? 'N/A'); ?></td>
                                </tr>
                            <?php endforeach; ?>
                        </tbody>
                    </table>
                </div>
            <?php endif; ?>
        </div>
    <?php else: ?>
        <div class="dashboard-header">
            <h1>Deals &amp; negotiations</h1>
            <p class="subtitle">Follow every contract you are part of, renegotiate prices, settle payments and keep your receipts in one place.</p>
        </div>

        <div class="page-navigation-bar">
            <a href="index.php" class="btn-sm secondary">&larr; Back to Dashboard</a>
        </div>
    <?php endif; ?>

    <div class="dc">
        <h2 class="dc-section-title"><?= $activeDeal ? 'All your deals' : 'Your active deals &amp; contracts'; ?></h2>

        <?php if ($userDeals->isEmpty()): ?>
            <section class="dc-empty">
                <span class="dc-stat-icon"><?= $icons['leaf']; ?></span>
                <h2>No deals yet</h2>
                <p>When a bid is accepted, the contract will show up here.</p>
            </section>
        <?php else: ?>
            <section class="dc-grid" aria-label="Your deals">
                <?php foreach ($userDeals as $d): ?>
                    <?php
                        $cName = $d->offer->listing->stock->cycle->crop->crop_name ?? 'Crop';
                        $sName = $d->offer->listing->stock->cycle->farmer->full_name ?? 'Farmer';
                        $bName = $d->offer->buyer->full_name ?? 'Buyer';
                        $qty   = (float)($d->offer->listing->quantity_kg ?? 0);
                        $rate  = dc_price($d);
                        $val   = $qty * $rate;
                        $dsc   = dc_status_class($d->status ?? 'active');
                    ?>
                    <article class="dc-card <?= $dsc; ?>">
                        <div class="dc-card-head">
                            <div class="dc-crop">
                                <span class="dc-crop-icon"><?= $icons['leaf']; ?></span>
                                <div>
                                    <h2><?= dc_e($cName); ?></h2>
                                    <span class="dc-muted">Deal #<?= (int)$d->id; ?></span>
                                </div>
                            </div>
                            <span class="dc-badge <?= $dsc; ?>"><?= dc_e(strtoupper($d->status ?? 'ACTIVE')); ?></span>
                        </div>

                        <p class="dc-muted dc-line">Seller: <strong><?= dc_e($sName); ?></strong> &middot; Buyer: <strong><?= dc_e($bName); ?></strong></p>

                        <dl class="dc-metrics">
                            <div class="dc-metric"><dt>Quantity</dt><dd><?= number_format($qty, 2); ?> kg</dd></div>
                            <div class="dc-metric"><dt>Agreed rate</dt><dd>PHP <?= number_format($rate, 2); ?>/kg</dd></div>
                            <div class="dc-metric total"><dt>Total value</dt><dd>PHP <?= number_format($val, 2); ?></dd></div>
                        </dl>

                        <p class="dc-muted dc-line">Delivery: <strong><?= dc_e($d->delivery_date ?: 'TBD'); ?></strong></p>

                        <div class="dc-actions">
                            <a class="dc-btn dc-btn-sm dc-btn-primary" href="deal.php?id=<?= (int)$d->id; ?>">View &amp; negotiate</a>
                            <a class="dc-btn dc-btn-sm dc-btn-ghost" href="payment.php?deal_id=<?= (int)$d->id; ?>">Payment</a>
                            <a class="dc-btn dc-btn-sm dc-btn-ghost" href="receipt.php?deal_id=<?= (int)$d->id; ?>">Receipt</a>
                        </div>
                    </article>
                <?php endforeach; ?>
            </section>
        <?php endif; ?>
    </div>

    <footer class="site-footer">
        <p><small>&copy; <?= date('Y'); ?> CropDirect Negotiation Portal</small></p>
    </footer>
    </main></div>
</body>
</html>