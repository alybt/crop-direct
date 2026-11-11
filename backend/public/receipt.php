<?php
require_once __DIR__ . '/init.php';

use App\Models\Deal;

$user = require_login('');
$dealId = isset($_GET['deal_id']) ? (int)$_GET['deal_id'] : (isset($_GET['id']) ? (int)$_GET['id'] : 0);

/* ------------------------------------------------------------------
 * Helpers (prefixed so they can never collide with init.php helpers)
 * ------------------------------------------------------------------ */
function rc_e($v): string {
    return htmlspecialchars((string)$v, ENT_QUOTES, 'UTF-8');
}

function rc_status_class(?string $s): string {
    $s = strtolower((string)$s);
    if ($s === 'cancelled') return 'is-cancelled';
    if ($s === 'completed') return 'is-done';
    return 'is-live';
}

function rc_status_label(?string $s): string {
    return ucfirst(str_replace('_', ' ', strtolower((string)($s ?: 'active'))));
}

function rc_date($v, string $fmt = 'F d, Y'): string {
    $ts = $v ? strtotime((string)$v) : false;
    return $ts ? date($fmt, $ts) : 'N/A';
}

/** Quantity, rate, total, paid and balance for one deal. */
function rc_totals($deal): array {
    $qty   = (float)($deal->offer->listing->quantity_kg ?? 0);
    $rate  = (float)($deal->agree_price_per_kg ?: $deal->agreed_price_per_kg);
    $total = $qty * $rate;
    $paid  = (float)$deal->payments->sum('amount');
    $bal   = max(0, round($total - $paid, 2));
    return compact('qty', 'rate', 'total', 'paid', 'bal');
}

/** Admin, or the buyer / seller on this deal. */
function rc_can_access($deal, $user): bool {
    if ($user->role === 'admin') return true;
    $buyerId  = (int)($deal->offer->buyer_id ?? 0);
    $farmerId = (int)($deal->offer->listing->stock->cycle->farmer_id ?? 0);
    return (int)$user->id === $buyerId || (int)$user->id === $farmerId;
}

/* ------------------------------------------------------------------
 * Data
 * ------------------------------------------------------------------ */
$selectedDeal = null;
if ($dealId > 0) {
    $found = Deal::with([
        'offer.buyer',
        'offer.listing.stock.cycle.crop',
        'offer.listing.stock.cycle.farmer',
        'dealInspections',
        'payments',
        'adjustments'
    ])->find($dealId);

    if ($found && rc_can_access($found, $user)) {
        $selectedDeal = $found;
    } else {
        set_flash('error', "Deal #{$dealId} was not found, or you cannot view its receipt.");
    }
}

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
$deals = $query->get();

// Summary figures
$totalDeals = $deals->count();
$settled = 0; $totalValue = 0; $totalPaidAll = 0;
foreach ($deals as $d) {
    $t = rc_totals($d);
    $totalValue   += $t['total'];
    $totalPaidAll += $t['paid'];
    if ($t['total'] > 0 && $t['bal'] <= 0) $settled++;
}

$icons = [
    'leaf'    => '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M11 20A7 7 0 0 1 9.8 6.1C15.5 5 17 4.5 19 2c1 2 2 4.2 2 8 0 5.5-4.8 10-10 10Z"/><path d="M2 21c0-3 1.9-5.5 6-7"/></svg>',
    'receipt' => '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 3v18l2.5-1.5L10 21l2-1.5 2 1.5 2.5-1.5L19 21V3l-2.5 1.5L14 3l-2 1.5L10 3 7.5 4.5z"/><path d="M9 8h6M9 12h6M9 16h3"/></svg>',
    'check'   => '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="m8 12 3 3 5-6"/></svg>',
    'coin'    => '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M14.5 9a2.5 2.5 0 0 0-2.5-1.5c-1.4 0-2.5.8-2.5 2s1 1.7 2.5 2 2.5.8 2.5 2-1.1 2-2.5 2A2.7 2.7 0 0 1 9.5 14.5M12 6v1.5M12 16.5V18"/></svg>',
    'wallet'  => '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 7a2 2 0 0 1 2-2h13v4"/><path d="M3 7v11a2 2 0 0 0 2 2h14a1 1 0 0 0 1-1v-9a1 1 0 0 0-1-1H5a2 2 0 0 1-2-2Z"/><circle cx="16" cy="14" r="1"/></svg>',
    'print'   => '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9V3h12v6M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><rect x="6" y="14" width="12" height="7" rx="1"/></svg>',
];
?>
<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>CropDirect - Transaction Receipt &amp; History</title>
    <link rel="preconnect" href="https://fonts.googleapis.com">
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
    <link href="https://fonts.googleapis.com/css2?family=Bricolage+Grotesque:wght@600;700;800&family=DM+Sans:wght@400;500;700&display=swap" rel="stylesheet">
    <style>
        /* Same top action bar used on my_listings.php / payment.php */
        .page-navigation-bar {
            display: flex;
            gap: 10px;
            align-items: center;
            flex-wrap: wrap;
            margin-bottom: 24px;
        }

        /* Everything below is scoped to .rc and uses an rc- prefix, so it
           cannot clash with the global stylesheet that render_nav() loads. */
        .rc {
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
        .rc *, .rc *::before, .rc *::after { box-sizing: border-box; }
        .rc h2, .rc h3 { font-family: var(--font-head); color: var(--teal); line-height: 1.15; margin: 0; }
        .rc :focus-visible { outline: 3px solid var(--teal); outline-offset: 2px; border-radius: 6px; }

        /* Buttons */
        .rc-btn {
            display: inline-flex; align-items: center; justify-content: center; gap: .5rem;
            min-height: 44px; padding: .6rem 1.15rem; border: 0; border-radius: 12px;
            font: 700 .95rem/1 var(--font-body); text-decoration: none; cursor: pointer;
            transition: background .15s, transform .1s;
        }
        .rc-btn:active { transform: translateY(1px); }
        .rc-btn-primary { background: var(--amber); color: var(--teal); box-shadow: 0 4px 0 rgba(11, 60, 73, .18); }
        .rc-btn-ghost { background: transparent; color: var(--teal); border: 2px solid var(--teal); }
        .rc-btn-sm { min-height: 40px; padding: .5rem .9rem; font-size: .88rem; border-radius: 10px; }
        @media (hover: hover) {
            .rc-btn-primary:hover { background: var(--tangerine); color: var(--jet); }
            .rc-btn-ghost:hover { background: var(--teal); color: var(--ivory); }
        }

        /* Headings */
        .rc-title { font-size: 1.5rem; margin: 2rem 0 .4rem; }
        .rc-sub { margin: 0 0 1rem; color: var(--jet-70); max-width: 60ch; }

        /* Summary */
        .rc-summary { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: .9rem; margin-bottom: 1.75rem; }
        .rc-stat { background: var(--frozen); border-radius: var(--radius); padding: 1rem 1.1rem; display: flex; align-items: center; gap: .85rem; min-width: 0; }
        .rc-stat-icon { flex: none; width: 42px; height: 42px; display: grid; place-items: center; background: var(--ivory); color: var(--verdigris); border-radius: 12px; }
        .rc-stat-icon.warm { color: var(--tangerine); }
        .rc-stat-value { font: 800 1.3rem/1.1 var(--font-head); color: var(--teal); overflow-wrap: anywhere; }
        .rc-stat-label { font-size: .85rem; color: var(--jet-70); }

        /* Badges / tags */
        .rc-badge { display: inline-flex; align-items: center; gap: .4rem; padding: .3rem .7rem; border-radius: 999px; font-size: .78rem; font-weight: 700; background: var(--ivory); color: var(--teal); white-space: nowrap; }
        .rc-badge::before { content: ""; width: 8px; height: 8px; border-radius: 50%; background: currentColor; }
        .rc-badge.is-live::before { background: var(--verdigris); }
        .rc-badge.is-done::before { background: var(--teal); }
        .rc-badge.is-cancelled::before { background: var(--pink); }
        .rc-tag { display: inline-block; padding: .2rem .6rem; border-radius: 8px; background: var(--pink); color: var(--jet); font-size: .78rem; font-weight: 700; }
        .rc-muted { font-size: .85rem; color: var(--jet-70); }

        /* Receipt */
        .rc-receipt {
            background: var(--frozen); border-radius: var(--radius); box-shadow: var(--shadow);
            border-top: 6px solid var(--verdigris); overflow: hidden; margin: 0;
        }
        .rc-receipt.is-cancelled { border-top-color: var(--pink); }
        .rc-receipt.is-done { border-top-color: var(--teal); }

        .rc-head { display: flex; justify-content: space-between; align-items: flex-start; gap: 1rem; flex-wrap: wrap; padding: 1.35rem 1.35rem 1rem; }
        .rc-head-title { display: flex; align-items: center; gap: .75rem; min-width: 0; }
        .rc-head-icon { flex: none; width: 48px; height: 48px; display: grid; place-items: center; border-radius: 14px; background: var(--ivory); color: var(--verdigris); }
        .rc-head h2 { font-size: 1.45rem; }

        .rc-meta { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: .6rem; margin: 0; padding: 0 1.35rem 1.25rem; }
        .rc-meta div { background: var(--ivory); border-radius: 12px; padding: .65rem .8rem; min-width: 0; }
        .rc-meta dt { font-size: .76rem; color: var(--jet-70); margin: 0 0 .15rem; }
        .rc-meta dd { margin: 0; font: 700 1rem/1.3 var(--font-head); color: var(--teal); overflow-wrap: anywhere; }

        .rc-section { background: var(--ivory); margin: 0 1.35rem 1rem; border-radius: 14px; padding: 1rem 1.1rem; }
        .rc-section h3 { font-size: 1.05rem; margin-bottom: .6rem; display: flex; align-items: center; gap: .5rem; }
        .rc-section h3::before { content: ""; width: 10px; height: 10px; border-radius: 3px; background: var(--amber); }

        .rc-rows { margin: 0; }
        .rc-row { display: flex; justify-content: space-between; gap: 1rem; padding: .55rem 0; border-top: 1px dashed var(--line); }
        .rc-row:first-child { border-top: 0; }
        .rc-row dt { color: var(--jet-70); font-size: .92rem; min-width: 0; }
        .rc-row dt small { display: block; font-size: .82rem; }
        .rc-row dd { margin: 0; font-weight: 700; text-align: right; overflow-wrap: anywhere; min-width: 0; }
        .rc-row dd small { display: block; font-weight: 400; font-size: .82rem; color: var(--jet-70); }
        .rc-row.total dd { font: 800 1.2rem var(--font-head); color: var(--jet); }
        .rc-note { margin: 0; color: var(--jet-70); font-style: italic; }

        .rc-balance { display: flex; justify-content: space-between; align-items: center; gap: 1rem; flex-wrap: wrap; background: var(--teal); color: var(--ivory); margin: 0 1.35rem 1rem; border-radius: 14px; padding: .9rem 1.1rem; }
        .rc-balance strong { font: 800 1.3rem var(--font-head); color: var(--amber); }
        .rc-balance.paid strong { color: #fff; }

        .rc-foot { display: flex; justify-content: space-between; align-items: center; gap: .75rem; flex-wrap: wrap; padding: 1rem 1.35rem 1.35rem; }
        .rc-foot-actions { display: flex; gap: .6rem; flex-wrap: wrap; }

        /* Table */
        .rc-table-wrap { background: var(--frozen); border-radius: var(--radius); box-shadow: var(--shadow); overflow: hidden; }
        .rc-table { width: 100%; border-collapse: collapse; font-size: .92rem; margin: 0; }
        .rc-table th { text-align: left; background: var(--teal); color: var(--ivory); font: 700 .8rem var(--font-body); padding: .8rem .9rem; white-space: nowrap; border: 0; }
        .rc-table td { padding: .8rem .9rem; border: 0; border-top: 1px solid var(--line); vertical-align: middle; background: transparent; }
        @media (hover: hover) { .rc-table tbody tr:hover td { background: rgba(255, 244, 224, .55); } }
        .rc-table .num { font-weight: 700; color: var(--teal); white-space: nowrap; }
        .rc-row-actions { display: flex; gap: .4rem; flex-wrap: wrap; }
        .rc-row-actions .rc-btn { min-height: 36px; padding: .4rem .7rem; font-size: .82rem; border-radius: 9px; }

        /* Empty */
        .rc-empty { background: var(--frozen); border-radius: var(--radius); padding: 3rem 1.5rem; text-align: center; }
        .rc-empty .rc-stat-icon { margin: 0 auto 1rem; width: 60px; height: 60px; }
        .rc-empty h2 { font-size: 1.5rem; margin-bottom: .5rem; }
        .rc-empty p { margin: 0 auto; max-width: 42ch; color: var(--jet-70); }

        /* Responsive */
        @media (max-width: 1023px) { .rc-summary { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
        @media (max-width: 860px) {
            .rc-meta { grid-template-columns: 1fr; }
            /* Table becomes a stack of cards */
            .rc-table thead { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); }
            .rc-table, .rc-table tbody, .rc-table tr, .rc-table td { display: block; width: 100%; }
            .rc-table-wrap { background: transparent; box-shadow: none; border-radius: 0; overflow: visible; }
            .rc-table tbody { display: grid; gap: 1rem; }
            .rc-table tr { background: var(--frozen); border-radius: var(--radius); box-shadow: var(--shadow); padding: .5rem 1rem; border-top: 6px solid var(--verdigris); }
            .rc-table tr.is-cancelled { border-top-color: var(--pink); }
            .rc-table tr.is-done { border-top-color: var(--teal); }
            .rc-table td { display: flex; justify-content: space-between; align-items: center; gap: 1rem; border-top: 1px dashed var(--line); padding: .55rem 0; text-align: right; }
            .rc-table td:first-child { border-top: 0; }
            .rc-table td::before { content: attr(data-label); font-size: .78rem; font-weight: 700; color: var(--jet-70); text-align: left; flex: none; }
            .rc-table td.actions-cell { display: block; text-align: left; }
            .rc-table td.actions-cell::before { display: none; }
            .rc-table tbody tr:hover td { background: transparent; }
        }
        @media (max-width: 640px) {
            .rc-summary { gap: .6rem; }
            .rc-stat { padding: .8rem; flex-direction: column; align-items: flex-start; gap: .5rem; }
            .rc-row { flex-direction: column; gap: .1rem; }
            .rc-row dd { text-align: left; }
            .rc-section, .rc-balance { margin-left: .75rem; margin-right: .75rem; }
            .rc-head, .rc-meta, .rc-foot { padding-left: .75rem; padding-right: .75rem; }
            .rc-foot-actions, .rc-foot-actions .rc-btn, .rc-row-actions .rc-btn { width: 100%; }
        }
        @media (prefers-reduced-motion: reduce) { .rc * { transition: none !important; } }

        /* Print: show only the receipt, black on white, whatever render_nav() outputs */
        @media print {
            body * { visibility: hidden; }
            .rc-receipt, .rc-receipt * { visibility: visible; }
            .rc-receipt {
                position: absolute; left: 0; top: 0; width: 100%;
                box-shadow: none; background: #fff; color: #000;
                border: 1px solid #999; border-top: 6px solid #000;
            }
            .rc-section, .rc-meta div { background: #f6f6f6; }
            .rc-balance { background: #fff; color: #000; border: 1px solid #000; }
            .rc-balance strong { color: #000; }
            .rc-foot { display: none; }
        }
    </style>
</head>
<body>
    <?php render_nav(''); ?>

    <div class="dashboard-header">
        <h1>Transaction receipt &amp; history</h1>
        <p class="subtitle">View and print official receipts, and look back on every deal on CropDirect.</p>
    </div>

    <!-- Navigation Bar (same pattern as my_listings.php) -->
    <div class="page-navigation-bar">
        <a href="index.php" class="btn-sm secondary">&larr; Back to Dashboard</a>
        <?php if ($selectedDeal): ?>
            <a href="receipt.php" class="btn-sm">All Receipts</a>
            <a href="payment.php?deal_id=<?= (int)$selectedDeal->id; ?>" class="btn-sm">Payments</a>
            <a href="deal.php?id=<?= (int)$selectedDeal->id; ?>" class="btn-sm">Contract Workspace</a>
        <?php else: ?>
            <a href="payment.php" class="btn-sm">Payments</a>
        <?php endif; ?>
    </div>

    <div class="rc">
        <?php if (!$deals->isEmpty() && !$selectedDeal): ?>
            <section class="rc-summary" aria-label="Transaction summary">
                <div class="rc-stat">
                    <span class="rc-stat-icon"><?= $icons['receipt']; ?></span>
                    <div><div class="rc-stat-value"><?= $totalDeals; ?></div><div class="rc-stat-label">Total transactions</div></div>
                </div>
                <div class="rc-stat">
                    <span class="rc-stat-icon"><?= $icons['check']; ?></span>
                    <div><div class="rc-stat-value"><?= $settled; ?></div><div class="rc-stat-label">Paid in full</div></div>
                </div>
                <div class="rc-stat">
                    <span class="rc-stat-icon warm"><?= $icons['coin']; ?></span>
                    <div><div class="rc-stat-value">PHP <?= number_format($totalValue, 2); ?></div><div class="rc-stat-label">Total contract value</div></div>
                </div>
                <div class="rc-stat">
                    <span class="rc-stat-icon warm"><?= $icons['wallet']; ?></span>
                    <div><div class="rc-stat-value">PHP <?= number_format($totalPaidAll, 2); ?></div><div class="rc-stat-label">Total paid</div></div>
                </div>
            </section>
        <?php endif; ?>

        <?php if ($selectedDeal): ?>
            <?php
                $t          = rc_totals($selectedDeal);
                $cName      = $selectedDeal->offer->listing->stock->cycle->crop->crop_name ?? 'Agricultural Crop';
                $grade      = $selectedDeal->offer->listing->stock->quality_grade ?? 'Standard Grade';
                $buyer      = $selectedDeal->offer->buyer;
                $farmer     = $selectedDeal->offer->listing->stock->cycle->farmer;
                $inspection = $selectedDeal->dealInspections->last();
                $rStatus    = $selectedDeal->status ?? 'completed';
                $rsc        = rc_status_class($rStatus);
                $lastPaidAt = $selectedDeal->payments->max('paid_at');
            ?>
            <article class="rc-receipt <?= $rsc; ?>" aria-label="Official transaction receipt">
                <div class="rc-head">
                    <div class="rc-head-title">
                        <span class="rc-head-icon"><?= $icons['receipt']; ?></span>
                        <div>
                            <h2>Official transaction receipt</h2>
                            <span class="rc-muted">CropDirect &middot; Deal #<?= (int)$selectedDeal->id; ?></span>
                        </div>
                    </div>
                    <span class="rc-badge <?= $rsc; ?>"><?= rc_e(rc_status_label($rStatus)); ?></span>
                </div>

                <dl class="rc-meta">
                    <div><dt>Receipt reference</dt><dd>CD-REC-<?= str_pad((string)$selectedDeal->id, 6, '0', STR_PAD_LEFT); ?></dd></div>
                    <div><dt>Last payment date</dt><dd><?= rc_e(rc_date($lastPaidAt)); ?></dd></div>
                    <div><dt>Contract status</dt><dd><?= rc_e(rc_status_label($rStatus)); ?></dd></div>
                </dl>

                <section class="rc-section" aria-label="Participating parties">
                    <h3>Participating parties</h3>
                    <dl class="rc-rows">
                        <div class="rc-row">
                            <dt>Seller / farm operator</dt>
                            <dd><?= rc_e($farmer->full_name ?? 'N/A'); ?><small><?= rc_e($farmer->email ?? ''); ?></small></dd>
                        </div>
                        <div class="rc-row">
                            <dt>Buyer / verified bidder</dt>
                            <dd><?= rc_e($buyer->full_name ?? 'N/A'); ?><small><?= rc_e($buyer->email ?? ''); ?></small></dd>
                        </div>
                    </dl>
                </section>

                <section class="rc-section" aria-label="Product and sale specifications">
                    <h3>Product &amp; sale specifications</h3>
                    <dl class="rc-rows">
                        <div class="rc-row">
                            <dt>Item description</dt>
                            <dd><?= rc_e($cName); ?> <span class="rc-tag"><?= rc_e($grade); ?></span></dd>
                        </div>
                        <div class="rc-row"><dt>Volume</dt><dd><?= number_format($t['qty'], 2); ?> kg</dd></div>
                        <div class="rc-row"><dt>Agreed price</dt><dd>PHP <?= number_format($t['rate'], 2); ?> / kg</dd></div>
                        <div class="rc-row"><dt>Delivery date</dt><dd><?= rc_e(rc_date($selectedDeal->delivery_date)); ?></dd></div>
                        <div class="rc-row">
                            <dt>Inspection result</dt>
                            <dd><?= $inspection
                                ? rc_e($inspection->inspection_status ?? 'Recorded') . ' (Accepted: ' . ($inspection->accepted ? 'Yes' : 'No') . ')'
                                : 'Completed verification'; ?></dd>
                        </div>
                        <div class="rc-row total"><dt>Total gross amount</dt><dd>PHP <?= number_format($t['total'], 2); ?></dd></div>
                    </dl>
                </section>

                <section class="rc-section" aria-label="Payment breakdown">
                    <h3>Payment breakdown</h3>
                    <?php if ($selectedDeal->payments->isEmpty()): ?>
                        <p class="rc-note">No payment records found.</p>
                    <?php else: ?>
                        <dl class="rc-rows">
                            <?php foreach ($selectedDeal->payments as $p): ?>
                                <div class="rc-row">
                                    <dt><?= rc_e($p->payment_type ?? 'Payment'); ?><small><?= rc_e(rc_date($p->paid_at, 'M d, Y g:i A')); ?></small></dt>
                                    <dd>PHP <?= number_format((float)$p->amount, 2); ?><small>via <?= rc_e($p->paid_in ?? 'N/A'); ?></small></dd>
                                </div>
                            <?php endforeach; ?>
                        </dl>
                    <?php endif; ?>
                    <dl class="rc-rows" style="margin-top:.4rem">
                        <div class="rc-row total"><dt>Total amount paid</dt><dd>PHP <?= number_format($t['paid'], 2); ?></dd></div>
                    </dl>
                </section>

                <div class="rc-balance <?= $t['bal'] <= 0 ? 'paid' : ''; ?>">
                    <span><?= $t['bal'] <= 0 ? 'Balance &mdash; paid in full' : 'Remaining balance'; ?></span>
                    <strong>PHP <?= number_format($t['bal'], 2); ?></strong>
                </div>

                <div class="rc-foot">
                    <span class="rc-muted">Keep this receipt for your records.</span>
                    <div class="rc-foot-actions">
                        <button type="button" class="rc-btn rc-btn-primary" onclick="window.print();"><?= $icons['print']; ?> Print official receipt</button>
                        <a class="rc-btn rc-btn-ghost" href="deal.php?id=<?= (int)$selectedDeal->id; ?>">View full contract workspace</a>
                    </div>
                </div>
            </article>
        <?php endif; ?>

        <h2 class="rc-title">Deals &amp; transaction history</h2>
        <p class="rc-sub">Historical record of finalized sales, verified shipments, and fulfilled bids.</p>

        <?php if ($deals->isEmpty()): ?>
            <section class="rc-empty">
                <span class="rc-stat-icon"><?= $icons['receipt']; ?></span>
                <h2>No transaction history yet</h2>
                <p>Once a deal is made, its receipt will be available here to view and print.</p>
            </section>
        <?php else: ?>
            <div class="rc-table-wrap">
                <table class="rc-table">
                    <thead>
                        <tr>
                            <th>Deal</th>
                            <th>Crop</th>
                            <th>Seller</th>
                            <th>Buyer</th>
                            <th>Volume</th>
                            <th>Rate / kg</th>
                            <th>Total value</th>
                            <th>Total paid</th>
                            <th>Status</th>
                            <th>Receipt</th>
                        </tr>
                    </thead>
                    <tbody>
                        <?php foreach ($deals as $d): ?>
                            <?php
                                $dt        = rc_totals($d);
                                $dCrop     = $d->offer->listing->stock->cycle->crop->crop_name ?? 'Crop';
                                $dSeller   = $d->offer->listing->stock->cycle->farmer->full_name ?? 'Farmer';
                                $dBuyer    = $d->offer->buyer->full_name ?? 'Buyer';
                                $rowStatus = $d->status ?? 'active';
                                $rowClass  = rc_status_class($rowStatus);
                            ?>
                            <tr class="<?= $rowClass; ?>">
                                <td data-label="Deal" class="num">#<?= (int)$d->id; ?></td>
                                <td data-label="Crop"><?= rc_e($dCrop); ?></td>
                                <td data-label="Seller"><?= rc_e($dSeller); ?></td>
                                <td data-label="Buyer"><?= rc_e($dBuyer); ?></td>
                                <td data-label="Volume"><?= number_format($dt['qty'], 2); ?> kg</td>
                                <td data-label="Rate / kg" class="num">PHP <?= number_format($dt['rate'], 2); ?></td>
                                <td data-label="Total value" class="num">PHP <?= number_format($dt['total'], 2); ?></td>
                                <td data-label="Total paid" class="num">PHP <?= number_format($dt['paid'], 2); ?></td>
                                <td data-label="Status"><span class="rc-badge <?= $rowClass; ?>"><?= rc_e(rc_status_label($rowStatus)); ?></span></td>
                                <td class="actions-cell">
                                    <div class="rc-row-actions">
                                        <a class="rc-btn rc-btn-primary" href="receipt.php?deal_id=<?= (int)$d->id; ?>">Generate receipt</a>
                                        <a class="rc-btn rc-btn-ghost" href="deal.php?id=<?= (int)$d->id; ?>">Contract</a>
                                    </div>
                                </td>
                            </tr>
                        <?php endforeach; ?>
                    </tbody>
                </table>
            </div>
        <?php endif; ?>
    </div>

    <footer class="site-footer">
        <p><small>&copy; <?= date('Y'); ?> CropDirect Transaction Ledgers</small></p>
    </footer>
    </main></div>
</body>
</html>