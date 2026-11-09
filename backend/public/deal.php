<?php
require_once __DIR__ . '/init.php';

use App\Models\Deal;
use App\Models\Adjustment;

$user = require_login('');
$dealId = isset($_GET['id']) ? (int)$_GET['id'] : (isset($_GET['deal_id']) ? (int)$_GET['deal_id'] : 0);

// Handle Actions (e.g. Cancel Deal, Propose Adjustment)
if (($_SERVER['REQUEST_METHOD'] ?? 'GET') === 'POST' && isset($_POST['action'])) {
    $postDealId = (int)($_POST['deal_id'] ?? 0);
    $deal = Deal::with(['offer.listing.stock.cycle'])->find($postDealId);

    if ($deal) {
        $farmerId = $deal->offer->listing->stock->cycle->farmer_id ?? null;
        $buyerId = $deal->offer->buyer_id ?? null;
        $isParty = ($user->id === $buyerId || $user->id === $farmerId || $user->role === 'admin');

        if (!$isParty) {
            set_flash('error', "Unauthorized: You are not a party in this transaction.");
        } elseif ($_POST['action'] === 'cancel_deal') {
            $deal->status = 'cancelled';
            $deal->save();
            set_flash('success', "Deal #{$deal->id} has been cancelled successfully.");
        } elseif ($_POST['action'] === 'add_adjustment') {
            $revisedPrice = (float)($_POST['revised_price'] ?? 0);
            $reason = trim($_POST['reason'] ?? '');
            if ($revisedPrice > 0 && !empty($reason)) {
                Adjustment::create([
                    'deal_id' => $deal->id,
                    'original_price' => $deal->agreed_price_per_kg,
                    'revised_price' => $revisedPrice,
                    'reason' => $reason,
                ]);
                $deal->agree_price_per_kg = $revisedPrice;
                $deal->save();
                set_flash('success', "Negotiation terms updated: revised price of PHP " . number_format($revisedPrice, 2) . "/kg recorded.");
            } else {
                set_flash('error', "Please enter a valid revised price and reason for adjustment.");
            }
        }
    }
    header("Location: deal.php" . ($postDealId ? "?id={$postDealId}" : ''));
    exit;
}

// Fetch single deal if ID provided
$activeDeal = null;
if ($dealId > 0) {
    $activeDeal = Deal::with([
        'offer.buyer',
        'offer.listing.stock.cycle.crop',
        'offer.listing.stock.cycle.farmer',
        'adjustments',
        'dealInspections',
        'payments'
    ])->find($dealId);

    if ($activeDeal) {
        $farmerId = $activeDeal->offer->listing->stock->cycle->farmer_id ?? null;
        $buyerId = $activeDeal->offer->buyer_id ?? null;
        if ($user->role !== 'admin' && $user->id !== $buyerId && $user->id !== $farmerId) {
            set_flash('error', "Access Denied: You do not have permission to view Deal #{$dealId}.");
            $activeDeal = null;
        }
    }
}

// Fetch all deals involving this user
$query = Deal::with([
    'offer.buyer',
    'offer.listing.stock.cycle.crop',
    'offer.listing.stock.cycle.farmer',
    'payments'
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

// Presentation helpers
function deal_status_class(?string $s): string {
    $s = strtolower((string)$s);
    if ($s === 'cancelled') return 'is-cancel';
    if ($s === 'completed') return 'is-done';
    if ($s === 'paused' || $s === 'pending') return 'is-paused';
    return 'is-live';
}
function e($v): string { return htmlspecialchars((string)$v, ENT_QUOTES, 'UTF-8'); }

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
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>CropDirect - Deal &amp; Negotiation Page</title>
    <link rel="preconnect" href="https://fonts.googleapis.com">
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
    <link href="https://fonts.googleapis.com/css2?family=Bricolage+Grotesque:wght@600;700;800&family=DM+Sans:wght@400;500;700&display=swap" rel="stylesheet">
    <style>
        :root {
            --ivory: #FFF4E0; --frozen: #CFEFE9; --amber: #FFB627; --tangerine: #FF7A3D;
            --pink: #F25C78; --verdigris: #1B998B; --teal: #0B3C49; --jet: #1E2A2E;
            --jet-70: rgba(30, 42, 46, .7);
            --line: rgba(11, 60, 73, .14);
            --radius: 16px;
            --shadow: 0 1px 2px rgba(11, 60, 73, .08), 0 8px 24px -12px rgba(11, 60, 73, .25);
            --font-head: "Bricolage Grotesque", "Segoe UI", system-ui, sans-serif;
            --font-body: "DM Sans", "Segoe UI", system-ui, -apple-system, sans-serif;
        }
        *, *::before, *::after { box-sizing: border-box; }
        html { -webkit-text-size-adjust: 100%; }
        body { margin: 0; min-height: 100vh; display: flex; flex-direction: column; background: var(--ivory); color: var(--jet); font-family: var(--font-body); font-size: 1rem; line-height: 1.55; }
        h1, h2, h3 { font-family: var(--font-head); color: var(--teal); line-height: 1.15; margin: 0; }
        a { color: var(--teal); }
        :focus-visible { outline: 3px solid var(--teal); outline-offset: 2px; border-radius: 6px; }

        /* Navbar */
        .topbar { background: var(--teal); color: var(--ivory); box-shadow: 0 2px 12px rgba(11, 60, 73, .25); }
        .topbar-inner { max-width: 1180px; margin: 0 auto; padding: .6rem 1.25rem; display: flex; align-items: center; flex-wrap: wrap; gap: .35rem 1rem; }
        .brand { order: 1; display: flex; align-items: center; gap: .5rem; font-family: var(--font-head); font-weight: 800; font-size: 1.15rem; color: var(--ivory); text-decoration: none; }
        .brand-mark { width: 30px; height: 30px; display: grid; place-items: center; background: var(--amber); border-radius: 9px; color: var(--teal); }
        .brand-mark svg { width: 18px; height: 18px; }
        .nav-slot { display: contents; }
        .nav-slot hr, .nav-slot br { display: none; }
        .nav-slot > *:not(nav):not(ul):not(hr) { order: 2; margin: 0 0 0 auto; font-size: .8rem; line-height: 1.3; color: rgba(255, 244, 224, .82); }
        .nav-slot strong, .nav-slot b { color: var(--ivory); }
        .nav-slot nav, .nav-slot ul { order: 3; flex: 1 0 100%; display: flex; flex-wrap: wrap; align-items: center; gap: .15rem .25rem; margin: 0; padding: 0; list-style: none; font-size: 0; }
        .nav-slot li { display: contents; }
        .nav-slot a { display: inline-block; padding: .3rem .65rem; border-radius: 999px; color: var(--ivory); text-decoration: none; font-weight: 500; font-size: .84rem; line-height: 1.3; transition: background .15s, color .15s; }
        .nav-slot a:hover { background: var(--tangerine); color: var(--jet); }

        /* Layout */
        main { width: 100%; max-width: 1180px; margin: 0 auto; padding: 2rem 1.25rem 3rem; flex: 1; }
        .page-head { display: flex; align-items: flex-end; justify-content: space-between; gap: 1.25rem; flex-wrap: wrap; margin-bottom: 1.5rem; }
        .page-head h1 { font-size: clamp(1.9rem, 4vw, 2.7rem); font-weight: 800; letter-spacing: -.02em; }
        .page-head p { margin: .5rem 0 0; max-width: 56ch; color: var(--jet-70); }
        .section-title { font-size: 1.5rem; margin: 2.25rem 0 1rem; }
        .crumb { display: inline-flex; align-items: center; gap: .4rem; margin-bottom: .75rem; font-weight: 700; font-size: .9rem; text-decoration: none; }
        .crumb:hover { color: var(--tangerine); }

        /* Buttons */
        .btn { display: inline-flex; align-items: center; justify-content: center; gap: .5rem; min-height: 44px; padding: .6rem 1.15rem; border: 0; border-radius: 12px; font: 700 .95rem/1 var(--font-body); text-decoration: none; cursor: pointer; transition: background .15s, transform .1s, box-shadow .15s; }
        .btn:active { transform: translateY(1px); }
        .btn-primary { background: var(--amber); color: var(--teal); box-shadow: 0 4px 0 rgba(11, 60, 73, .18); }
        .btn-primary:hover { background: var(--tangerine); color: var(--jet); }
        .btn-secondary { background: var(--tangerine); color: var(--jet); }
        .btn-secondary:hover { background: var(--amber); }
        .btn-ghost { background: transparent; color: var(--teal); border: 2px solid var(--teal); }
        .btn-ghost:hover { background: var(--teal); color: var(--ivory); }
        .btn-danger { background: transparent; color: var(--jet); border: 2px solid var(--pink); }
        .btn-danger:hover { background: var(--pink); color: var(--jet); }
        .btn-sm { min-height: 40px; padding: .5rem .9rem; font-size: .88rem; border-radius: 10px; }

        /* Flash */
        .flash { margin-bottom: 1.25rem; padding: .8rem 1rem; border-radius: 12px; font-weight: 500; background: var(--frozen); border-left: 6px solid var(--verdigris); }
        .flash.error { border-left-color: var(--pink); background: #fff; }

        /* Stats */
        .summary { display: grid; grid-template-columns: repeat(4, 1fr); gap: .9rem; margin-bottom: 1.5rem; }
        .stat { background: var(--frozen); border-radius: var(--radius); padding: 1rem 1.1rem; display: flex; align-items: center; gap: .85rem; min-width: 0; }
        .stat-icon { flex: none; width: 42px; height: 42px; display: grid; place-items: center; background: var(--ivory); color: var(--verdigris); border-radius: 12px; }
        .stat-value { font: 800 1.2rem/1.1 var(--font-head); color: var(--teal); overflow-wrap: anywhere; }
        .stat-label { font-size: .85rem; color: var(--jet-70); }

        /* Cards */
        .card { background: var(--frozen); border-radius: var(--radius); box-shadow: var(--shadow); padding: 1.25rem; display: flex; flex-direction: column; gap: 1rem; border-top: 6px solid var(--verdigris); min-width: 0; }
        .card.is-paused { border-top-color: var(--tangerine); }
        .card.is-done { border-top-color: var(--teal); }
        .card.is-cancel { border-top-color: var(--pink); }
        .card.plain { border-top-color: var(--amber); }
        .card h2, .card h3 { font-size: 1.25rem; }
        .card > p { margin: 0; color: var(--jet-70); font-size: .95rem; }
        .card-head { display: flex; justify-content: space-between; align-items: flex-start; gap: .75rem; }
        .crop-title { display: flex; align-items: center; gap: .7rem; min-width: 0; }
        .crop-icon { flex: none; width: 46px; height: 46px; display: grid; place-items: center; border-radius: 14px; background: var(--ivory); color: var(--verdigris); }
        .crop-title h2 { font-size: 1.3rem; overflow-wrap: anywhere; }
        .muted { font-size: .82rem; color: var(--jet-70); }

        .badge { display: inline-flex; align-items: center; gap: .4rem; padding: .3rem .7rem; border-radius: 999px; font-size: .78rem; font-weight: 700; background: var(--ivory); color: var(--teal); white-space: nowrap; }
        .badge::before { content: ""; width: 8px; height: 8px; border-radius: 50%; background: currentColor; }
        .badge.is-live::before { background: var(--verdigris); }
        .badge.is-paused::before { background: var(--tangerine); }
        .badge.is-done::before { background: var(--teal); }
        .badge.is-cancel::before { background: var(--pink); }
        .tag { display: inline-block; padding: .2rem .6rem; border-radius: 8px; background: var(--pink); color: var(--jet); font-size: .78rem; font-weight: 700; }
        .tag.ok { background: var(--verdigris); color: #fff; }
        .tag.warn { background: var(--amber); color: var(--teal); }

        .metrics { display: grid; grid-template-columns: repeat(3, 1fr); gap: .6rem; margin: 0; }
        .metrics.two { grid-template-columns: repeat(2, 1fr); }
        .metric { background: var(--ivory); border-radius: 12px; padding: .65rem .75rem; min-width: 0; }
        .metric dt { font-size: .76rem; color: var(--jet-70); margin: 0 0 .15rem; }
        .metric dd { margin: 0; font: 700 1.02rem/1.25 var(--font-head); color: var(--teal); overflow-wrap: anywhere; }
        .metric.total dd { color: var(--jet); }
        .metric small { display: block; font: 500 .78rem var(--font-body); color: var(--jet-70); }

        .card-actions { display: flex; gap: .6rem; flex-wrap: wrap; align-items: center; margin-top: auto; }
        .card-actions form { margin: 0; }

        /* Layout grids */
        .grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 1.25rem; }
        .parties { display: grid; grid-template-columns: 1fr 1fr; gap: .6rem; }

        /* Forms */
        .form { display: grid; gap: .8rem; }
        .field { display: flex; flex-direction: column; gap: .3rem; min-width: 0; }
        .field label { font-size: .82rem; font-weight: 700; color: var(--teal); }
        .field input, .field textarea { width: 100%; min-height: 44px; padding: .55rem .75rem; font: 500 1rem var(--font-body); color: var(--jet); background: #fff; border: 2px solid rgba(11, 60, 73, .2); border-radius: 10px; }
        .field textarea { resize: vertical; min-height: 96px; }
        .field input:hover, .field textarea:hover { border-color: var(--verdigris); }
        .field input:focus, .field textarea:focus { outline: none; border-color: var(--teal); box-shadow: 0 0 0 3px rgba(255, 182, 39, .6); }

        /* Table */
        .table-wrap { overflow-x: auto; background: var(--frozen); border-radius: var(--radius); box-shadow: var(--shadow); }
        table { width: 100%; border-collapse: collapse; min-width: 520px; }
        th { text-align: left; font: 700 .8rem var(--font-body); text-transform: uppercase; letter-spacing: .04em; color: var(--ivory); background: var(--teal); padding: .75rem 1rem; }
        td { padding: .75rem 1rem; border-top: 1px solid var(--line); vertical-align: top; }
        tbody tr:nth-child(even) { background: rgba(255, 244, 224, .55); }

        .empty { background: var(--frozen); border-radius: var(--radius); padding: 3rem 1.5rem; text-align: center; }
        .empty .stat-icon { margin: 0 auto 1rem; width: 60px; height: 60px; }
        .empty h2 { font-size: 1.5rem; margin-bottom: .5rem; }
        .empty p { margin: 0 auto; max-width: 42ch; color: var(--jet-70); }

        /* Footer */
        .footer { background: var(--jet); color: rgba(255, 244, 224, .78); font-size: .9rem; }
        .footer-inner { max-width: 1180px; margin: 0 auto; padding: 1.4rem 1.25rem; display: flex; justify-content: space-between; flex-wrap: wrap; gap: .5rem 1rem; }
        .footer strong { color: var(--amber); font-family: var(--font-head); }

        @media (max-width: 980px) { .summary { grid-template-columns: repeat(2, 1fr); } }
        @media (max-width: 760px) { .grid { grid-template-columns: 1fr; } }
        @media (max-width: 480px) {
            main { padding-top: 1.5rem; }
            .summary { gap: .6rem; }
            .stat { padding: .8rem; flex-direction: column; align-items: flex-start; gap: .5rem; }
            .metrics, .parties { grid-template-columns: 1fr 1fr; }
            .metric.total { grid-column: 1 / -1; }
            .parties { grid-template-columns: 1fr; }
            .card-actions .btn, .card-actions form, .page-head .btn { width: 100%; }
            .card-actions form .btn { width: 100%; }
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
            <?php render_nav(''); ?>
        </div>
    </div>
</header>

<main>
    <?php if ($activeDeal): ?>
        <?php
            $cropName = $activeDeal->offer->listing->stock->cycle->crop->crop_name ?? 'Agricultural Crop';
            $buyer = $activeDeal->offer->buyer;
            $farmer = $activeDeal->offer->listing->stock->cycle->farmer;
            $quantityKg = (float)($activeDeal->offer->listing->quantity_kg ?? 0);
            $currentPricePerKg = (float)($activeDeal->agree_price_per_kg ?: $activeDeal->agreed_price_per_kg);
            $totalContractValue = $quantityKg * $currentPricePerKg;
            $totalPaid = (float)$activeDeal->payments->sum('amount');
            $balanceDue = max(0, $totalContractValue - $totalPaid);
            $latestAdjustment = $activeDeal->adjustments->last();
            $dealStatus = $activeDeal->status ?? 'active';
            $sc = deal_status_class($dealStatus);
            $payLabel = $totalPaid >= $totalContractValue ? 'Paid in full' : ($totalPaid > 0 ? 'Partially paid' : 'Pending payment');
            $payTag = $totalPaid >= $totalContractValue ? 'ok' : ($totalPaid > 0 ? 'warn' : '');
            $isOpen = !in_array($dealStatus, ['cancelled', 'completed'], true);
        ?>
        <a class="crumb" href="deal.php">&larr; Back to all deals</a>

        <div class="page-head">
            <div>
                <h1>Deal #<?= $activeDeal->id; ?></h1>
                <p>Contract and negotiation details for <?= e($cropName); ?>. Review the agreed terms, settle payments or propose a revised price.</p>
            </div>
            <span class="badge <?= $sc; ?>"><?= e(strtoupper($dealStatus)); ?></span>
        </div>

        <section class="summary" aria-label="Deal summary">
            <div class="stat">
                <span class="stat-icon"><?= $icons['coin']; ?></span>
                <div><div class="stat-value">PHP <?= number_format($totalContractValue, 2); ?></div><div class="stat-label">Contract value</div></div>
            </div>
            <div class="stat">
                <span class="stat-icon"><?= $icons['check']; ?></span>
                <div><div class="stat-value">PHP <?= number_format($totalPaid, 2); ?></div><div class="stat-label">Paid so far</div></div>
            </div>
            <div class="stat">
                <span class="stat-icon"><?= $icons['clock']; ?></span>
                <div><div class="stat-value">PHP <?= number_format($balanceDue, 2); ?></div><div class="stat-label">Balance due</div></div>
            </div>
            <div class="stat">
                <span class="stat-icon"><?= $icons['cal']; ?></span>
                <div><div class="stat-value"><?= e($activeDeal->delivery_date ?: 'TBD'); ?></div><div class="stat-label">Delivery date</div></div>
            </div>
        </section>

        <section class="grid" aria-label="Deal terms">
            <article class="card <?= $sc; ?>">
                <div class="card-head">
                    <div class="crop-title">
                        <span class="crop-icon"><?= $icons['leaf']; ?></span>
                        <div>
                            <h2><?= e($cropName); ?></h2>
                            <span class="muted">Agreed terms &amp; conditions</span>
                        </div>
                    </div>
                    <span class="tag">Grade: <?= e($activeDeal->offer->listing->stock->quality_grade ?? 'Standard'); ?></span>
                </div>

                <dl class="metrics">
                    <div class="metric"><dt>Volume</dt><dd><?= number_format($quantityKg, 2); ?> kg</dd></div>
                    <div class="metric">
                        <dt>Agreed price</dt>
                        <dd>PHP <?= number_format($currentPricePerKg, 2); ?>/kg
                            <?php if ($latestAdjustment): ?>
                                <small>Original: PHP <?= number_format((float)$latestAdjustment->original_price, 2); ?></small>
                            <?php endif; ?>
                        </dd>
                    </div>
                    <div class="metric total"><dt>Total value</dt><dd>PHP <?= number_format($totalContractValue, 2); ?></dd></div>
                </dl>

                <dl class="metrics two">
                    <div class="metric">
                        <dt>Transportation</dt>
                        <dd><?= ($activeDeal->offer->listing->is_transportation_avail ?? false) ? 'Handled by producer' : 'Buyer pickup'; ?></dd>
                    </div>
                    <div class="metric">
                        <dt>Payment status</dt>
                        <dd><span class="tag <?= $payTag; ?>"><?= $payLabel; ?></span></dd>
                    </div>
                </dl>
            </article>

            <article class="card plain">
                <div>
                    <h2>Parties</h2>
                    <span class="muted">Who is involved in this contract</span>
                </div>
                <dl class="metrics" style="grid-template-columns:1fr;">
                    <div class="metric">
                        <dt>Seller / Operator</dt>
                        <dd><?= e($farmer->full_name ?? 'N/A'); ?><small><?= e($farmer->email ?? ''); ?></small></dd>
                    </div>
                    <div class="metric">
                        <dt>Bidder / Buyer</dt>
                        <dd><?= e($buyer->full_name ?? 'N/A'); ?><small><?= e($buyer->email ?? ''); ?></small></dd>
                    </div>
                </dl>

                <div class="card-actions">
                    <a class="btn btn-sm btn-primary" href="payment.php?deal_id=<?= $activeDeal->id; ?>">Proceed to payment</a>
                    <a class="btn btn-sm btn-ghost" href="receipt.php?deal_id=<?= $activeDeal->id; ?>">Receipt &amp; invoices</a>
                    <?php if ($user->id === ($buyer->id ?? null) || $user->role === 'admin'): ?>
                        <a class="btn btn-sm btn-ghost" href="buyer/inspection.php?deal_id=<?= $activeDeal->id; ?>">Inspect goods on arrival</a>
                    <?php endif; ?>
                </div>
            </article>
        </section>

        <?php if ($isOpen): ?>
            <section class="grid" style="margin-top:1.25rem;" aria-label="Deal actions">
                <article class="card plain">
                    <div>
                        <h3>Price / terms renegotiation</h3>
                    </div>
                    <p>Buyer and seller can propose a revised price based on logistics or inspection results.</p>
                    <form class="form" method="POST" action="deal.php">
                        <input type="hidden" name="action" value="add_adjustment">
                        <input type="hidden" name="deal_id" value="<?= $activeDeal->id; ?>">
                        <div class="field">
                            <label for="revised_price">Revised price (PHP per kg)</label>
                            <input type="number" id="revised_price" name="revised_price" step="0.01" min="1" value="<?= $currentPricePerKg; ?>" inputmode="decimal" required>
                        </div>
                        <div class="field">
                            <label for="reason">Reason for adjustment</label>
                            <textarea id="reason" name="reason" rows="3" placeholder="e.g. Moisture deduction, arrival volume adjustment, freight compensation" required></textarea>
                        </div>
                        <button type="submit" class="btn btn-primary">Submit renegotiated terms</button>
                    </form>
                </article>

                <article class="card is-cancel">
                    <div>
                        <h3>Cancel deal</h3>
                    </div>
                    <p>Either party may cancel this contract if terms or conditions cannot be fulfilled. This action cannot be undone.</p>
                    <div class="card-actions">
                        <form method="POST" action="deal.php">
                            <input type="hidden" name="action" value="cancel_deal">
                            <input type="hidden" name="deal_id" value="<?= $activeDeal->id; ?>">
                            <button type="submit" class="btn btn-danger" onclick="return confirm('Are you sure you want to cancel Deal #<?= $activeDeal->id; ?>?');">Cancel deal</button>
                        </form>
                    </div>
                </article>
            </section>
        <?php endif; ?>

        <?php if ($activeDeal->adjustments->isNotEmpty()): ?>
            <h2 class="section-title">Adjustment history</h2>
            <div class="table-wrap">
                <table>
                    <thead>
                        <tr><th>ID</th><th>Original price</th><th>Revised price</th><th>Reason</th></tr>
                    </thead>
                    <tbody>
                        <?php foreach ($activeDeal->adjustments as $adj): ?>
                            <tr>
                                <td>#<?= $adj->id; ?></td>
                                <td>PHP <?= number_format((float)$adj->original_price, 2); ?></td>
                                <td><strong>PHP <?= number_format((float)$adj->revised_price, 2); ?></strong></td>
                                <td><?= e($adj->reason ?? 'N/A'); ?></td>
                            </tr>
                        <?php endforeach; ?>
                    </tbody>
                </table>
            </div>
        <?php endif; ?>
    <?php else: ?>
        <div class="page-head">
            <div>
                <h1>Deals &amp; negotiations</h1>
                <p>Follow every contract you are part of, renegotiate prices, settle payments and keep your receipts in one place.</p>
            </div>
        </div>
    <?php endif; ?>

    <h2 class="section-title"><?= $activeDeal ? 'All your deals' : 'Your active deals &amp; contracts'; ?></h2>
    <?php if ($userDeals->isEmpty()): ?>
        <section class="empty">
            <span class="stat-icon"><?= $icons['leaf']; ?></span>
            <h2>No deals yet</h2>
            <p>When a bid is accepted, the contract will show up here.</p>
        </section>
    <?php else: ?>
        <section class="grid" aria-label="Your deals">
            <?php foreach ($userDeals as $d): ?>
                <?php
                    $cName = $d->offer->listing->stock->cycle->crop->crop_name ?? 'Crop';
                    $sName = $d->offer->listing->stock->cycle->farmer->full_name ?? 'Farmer';
                    $bName = $d->offer->buyer->full_name ?? 'Buyer';
                    $qty = (float)($d->offer->listing->quantity_kg ?? 0);
                    $rate = (float)($d->agree_price_per_kg ?: $d->agreed_price_per_kg);
                    $val = $qty * $rate;
                    $dsc = deal_status_class($d->status ?? 'active');
                ?>
                <article class="card <?= $dsc; ?>">
                    <div class="card-head">
                        <div class="crop-title">
                            <span class="crop-icon"><?= $icons['leaf']; ?></span>
                            <div>
                                <h2><?= e($cName); ?></h2>
                                <span class="muted">Deal #<?= $d->id; ?></span>
                            </div>
                        </div>
                        <span class="badge <?= $dsc; ?>"><?= e(strtoupper($d->status ?? 'ACTIVE')); ?></span>
                    </div>

                    <p class="muted" style="margin:0;">Seller: <strong><?= e($sName); ?></strong> &middot; Buyer: <strong><?= e($bName); ?></strong></p>

                    <dl class="metrics">
                        <div class="metric"><dt>Quantity</dt><dd><?= number_format($qty, 2); ?> kg</dd></div>
                        <div class="metric"><dt>Agreed rate</dt><dd>PHP <?= number_format($rate, 2); ?>/kg</dd></div>
                        <div class="metric total"><dt>Total value</dt><dd>PHP <?= number_format($val, 2); ?></dd></div>
                    </dl>

                    <p class="muted" style="margin:0;">Delivery: <strong><?= e($d->delivery_date ?: 'TBD'); ?></strong></p>

                    <div class="card-actions">
                        <a class="btn btn-sm btn-primary" href="deal.php?id=<?= $d->id; ?>">View &amp; negotiate</a>
                        <a class="btn btn-sm btn-ghost" href="payment.php?deal_id=<?= $d->id; ?>">Payment</a>
                        <a class="btn btn-sm btn-ghost" href="receipt.php?deal_id=<?= $d->id; ?>">Receipt</a>
                    </div>
                </article>
            <?php endforeach; ?>
        </section>
    <?php endif; ?>
</main>

<footer class="footer">
    <div class="footer-inner">
        <span><strong>CropDirect</strong> Negotiation Portal</span>
        <span>&copy; <?= date('Y'); ?> CropDirect. All rights reserved.</span>
    </div>
</footer>

</body>
</html>