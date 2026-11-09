<?php
require_once __DIR__ . '/init.php';

use App\Models\Deal;

$user = require_login('');
$dealId = isset($_GET['deal_id']) ? (int)$_GET['deal_id'] : (isset($_GET['id']) ? (int)$_GET['id'] : 0);

$selectedDeal = null;
if ($dealId > 0) {
    $selectedDeal = Deal::with([
        'offer.buyer',
        'offer.listing.stock.cycle.crop',
        'offer.listing.stock.cycle.farmer',
        'dealInspections',
        'payments',
        'adjustments'
    ])->find($dealId);

    if ($selectedDeal) {
        $farmerId = $selectedDeal->offer->listing->stock->cycle->farmer_id ?? null;
        $buyerId = $selectedDeal->offer->buyer_id ?? null;
        if ($user->role !== 'admin' && $user->id !== $buyerId && $user->id !== $farmerId) {
            set_flash('error', "Access Denied: You cannot view receipts for Deal #{$dealId}.");
            $selectedDeal = null;
        }
    }
}

// Fetch all completed / settled deals for this user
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

// Summary figures for the header strip
$dealRate = fn($d) => (float)($d->agree_price_per_kg ?: $d->agreed_price_per_kg);
$dealQty  = fn($d) => (float)($d->offer->listing->quantity_kg ?? 0);
$totalDeals = $deals->count();
$settled    = $deals->filter(fn($d) => (float)$d->payments->sum('amount') >= $dealQty($d) * $dealRate($d) && $dealQty($d) * $dealRate($d) > 0)->count();
$totalValue = $deals->sum(fn($d) => $dealQty($d) * $dealRate($d));
$totalPaidAll = $deals->sum(fn($d) => (float)$d->payments->sum('amount'));

function status_class(?string $s): string {
    $s = strtolower((string)$s);
    if ($s === 'cancelled') return 'is-cancelled';
    if ($s === 'completed') return 'is-done';
    return 'is-live';
}

$icons = [
    'leaf'  => '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M11 20A7 7 0 0 1 9.8 6.1C15.5 5 17 4.5 19 2c1 2 2 4.2 2 8 0 5.5-4.8 10-10 10Z"/><path d="M2 21c0-3 1.9-5.5 6-7"/></svg>',
    'receipt'=> '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 3v18l2.5-1.5L10 21l2-1.5 2 1.5 2.5-1.5L19 21V3l-2.5 1.5L14 3l-2 1.5L10 3 7.5 4.5z"/><path d="M9 8h6M9 12h6M9 16h3"/></svg>',
    'check' => '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="m8 12 3 3 5-6"/></svg>',
    'coin'  => '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M14.5 9a2.5 2.5 0 0 0-2.5-1.5c-1.4 0-2.5.8-2.5 2s1 1.7 2.5 2 2.5.8 2.5 2-1.1 2-2.5 2A2.7 2.7 0 0 1 9.5 14.5M12 6v1.5M12 16.5V18"/></svg>',
    'wallet'=> '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 7a2 2 0 0 1 2-2h13v4"/><path d="M3 7v11a2 2 0 0 0 2 2h14a1 1 0 0 0 1-1v-9a1 1 0 0 0-1-1H5a2 2 0 0 1-2-2Z"/><circle cx="16" cy="14" r="1"/></svg>',
    'print' => '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9V3h12v6M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><rect x="6" y="14" width="12" height="7" rx="1"/></svg>',
];
?>
<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>CropDirect - Transaction Receipt &amp; History</title>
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
            margin: 0; min-height: 100vh; display: flex; flex-direction: column;
            background: var(--ivory); color: var(--jet);
            font-family: var(--font-body); font-size: 1rem; line-height: 1.55;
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

        .page-head { display: flex; align-items: flex-end; justify-content: space-between; gap: 1.25rem; flex-wrap: wrap; margin-bottom: 1.5rem; }
        .page-head h1 { font-size: clamp(1.9rem, 4vw, 2.7rem); font-weight: 800; letter-spacing: -.02em; }
        .page-head p { margin: .5rem 0 0; max-width: 56ch; color: var(--jet-70); }

        .section-title { font-size: 1.5rem; margin: 2.25rem 0 .4rem; }
        .section-sub { margin: 0 0 1rem; color: var(--jet-70); max-width: 60ch; }

        /* ---------- Buttons ---------- */
        .btn {
            display: inline-flex; align-items: center; justify-content: center; gap: .5rem;
            min-height: 44px; padding: .6rem 1.15rem; border: 0; border-radius: 12px;
            font: 700 .95rem/1 var(--font-body); text-decoration: none; cursor: pointer;
            transition: background .15s, transform .1s, box-shadow .15s;
        }
        .btn:active { transform: translateY(1px); }
        .btn-primary { background: var(--amber); color: var(--teal); box-shadow: 0 4px 0 rgba(11, 60, 73, .18); }
        .btn-primary:hover { background: var(--tangerine); color: var(--jet); }
        .btn-ghost { background: transparent; color: var(--teal); border: 2px solid var(--teal); }
        .btn-ghost:hover { background: var(--teal); color: var(--ivory); }
        .btn-sm { min-height: 40px; padding: .5rem .9rem; font-size: .88rem; border-radius: 10px; }

        /* ---------- Summary strip ---------- */
        .summary { display: grid; grid-template-columns: repeat(4, 1fr); gap: .9rem; margin-bottom: 1.75rem; }
        .stat { background: var(--frozen); border-radius: var(--radius); padding: 1rem 1.1rem; display: flex; align-items: center; gap: .85rem; }
        .stat-icon { flex: none; width: 42px; height: 42px; display: grid; place-items: center; background: var(--ivory); color: var(--verdigris); border-radius: 12px; }
        .stat-value { font: 800 1.3rem/1.1 var(--font-head); color: var(--teal); overflow-wrap: anywhere; }
        .stat-label { font-size: .85rem; color: var(--jet-70); }

        /* ---------- Badges / tags ---------- */
        .badge { display: inline-flex; align-items: center; gap: .4rem; padding: .3rem .7rem; border-radius: 999px; font-size: .78rem; font-weight: 700; background: var(--ivory); color: var(--teal); white-space: nowrap; }
        .badge::before { content: ""; width: 8px; height: 8px; border-radius: 50%; background: currentColor; }
        .badge.is-live::before { background: var(--verdigris); }
        .badge.is-done::before { background: var(--teal); }
        .badge.is-cancelled::before { background: var(--pink); }

        .tag { display: inline-block; padding: .2rem .6rem; border-radius: 8px; background: var(--pink); color: var(--jet); font-size: .78rem; font-weight: 700; }
        .tag.ok { background: var(--verdigris); color: #fff; }
        .tag.part { background: var(--amber); color: var(--teal); }

        /* ---------- Receipt ---------- */
        .receipt {
            background: var(--frozen); border-radius: var(--radius); box-shadow: var(--shadow);
            border-top: 6px solid var(--verdigris); overflow: hidden;
        }
        .receipt.is-cancelled { border-top-color: var(--pink); }
        .receipt.is-done { border-top-color: var(--teal); }

        .receipt-head { display: flex; justify-content: space-between; align-items: flex-start; gap: 1rem; flex-wrap: wrap; padding: 1.35rem 1.35rem 1rem; }
        .receipt-title { display: flex; align-items: center; gap: .75rem; min-width: 0; }
        .receipt-icon { flex: none; width: 48px; height: 48px; display: grid; place-items: center; border-radius: 14px; background: var(--ivory); color: var(--verdigris); }
        .receipt-title h2 { font-size: 1.45rem; }
        .muted { font-size: .85rem; color: var(--jet-70); }

        .meta { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: .6rem; margin: 0; padding: 0 1.35rem 1.25rem; }
        .meta div { background: var(--ivory); border-radius: 12px; padding: .65rem .8rem; min-width: 0; }
        .meta dt { font-size: .76rem; color: var(--jet-70); margin: 0 0 .15rem; }
        .meta dd { margin: 0; font: 700 1rem/1.3 var(--font-head); color: var(--teal); overflow-wrap: anywhere; }

        .rsection { background: var(--ivory); margin: 0 1.35rem 1rem; border-radius: 14px; padding: 1rem 1.1rem; }
        .rsection h3 { font-size: 1.05rem; margin-bottom: .6rem; display: flex; align-items: center; gap: .5rem; }
        .rsection h3::before { content: ""; width: 10px; height: 10px; border-radius: 3px; background: var(--amber); }

        .rows { margin: 0; }
        .rows .row { display: flex; justify-content: space-between; gap: 1rem; padding: .55rem 0; border-top: 1px dashed var(--line); }
        .rows .row:first-child { border-top: 0; }
        .rows dt { color: var(--jet-70); font-size: .92rem; }
        .rows dd { margin: 0; font-weight: 700; text-align: right; overflow-wrap: anywhere; min-width: 0; }
        .rows dd small { display: block; font-weight: 400; font-size: .82rem; color: var(--jet-70); }
        .rows .row.total dd { font: 800 1.2rem var(--font-head); color: var(--jet); }
        .empty-note { margin: 0; color: var(--jet-70); font-style: italic; }

        .receipt-foot {
            display: flex; justify-content: space-between; align-items: center; gap: .75rem; flex-wrap: wrap;
            padding: 1rem 1.35rem 1.35rem;
        }
        .foot-actions { display: flex; gap: .6rem; flex-wrap: wrap; }

        .balance-strip { display: flex; justify-content: space-between; align-items: center; gap: 1rem; flex-wrap: wrap; background: var(--teal); color: var(--ivory); margin: 0 1.35rem 1rem; border-radius: 14px; padding: .9rem 1.1rem; }
        .balance-strip strong { font: 800 1.3rem var(--font-head); color: var(--amber); }

        /* ---------- Table ---------- */
        .table-wrap { background: var(--frozen); border-radius: var(--radius); box-shadow: var(--shadow); overflow: hidden; }
        table.data { width: 100%; border-collapse: collapse; font-size: .92rem; }
        table.data th { text-align: left; background: var(--teal); color: var(--ivory); font: 700 .8rem var(--font-body); padding: .8rem .9rem; white-space: nowrap; }
        table.data td { padding: .8rem .9rem; border-top: 1px solid var(--line); vertical-align: middle; }
        table.data tbody tr:hover { background: rgba(255, 244, 224, .55); }
        table.data .num { font-weight: 700; color: var(--teal); white-space: nowrap; }
        .row-actions { display: flex; gap: .4rem; flex-wrap: wrap; }
        .row-actions .btn { min-height: 36px; padding: .4rem .7rem; font-size: .82rem; border-radius: 9px; }

        .empty { background: var(--frozen); border-radius: var(--radius); padding: 3rem 1.5rem; text-align: center; }
        .empty .stat-icon { margin: 0 auto 1rem; width: 60px; height: 60px; }
        .empty h2 { font-size: 1.5rem; margin-bottom: .5rem; }
        .empty p { margin: 0 auto; max-width: 42ch; color: var(--jet-70); }

        /* ---------- Footer ---------- */
        .footer { background: var(--jet); color: rgba(255, 244, 224, .78); font-size: .9rem; }
        .footer-inner { max-width: 1180px; margin: 0 auto; padding: 1.4rem 1.25rem; display: flex; justify-content: space-between; flex-wrap: wrap; gap: .5rem 1rem; }
        .footer strong { color: var(--amber); font-family: var(--font-head); }

        /* ---------- Responsive ---------- */
        @media (max-width: 980px) {
            .summary { grid-template-columns: repeat(2, 1fr); }
        }
        @media (max-width: 860px) {
            .meta { grid-template-columns: 1fr; }
            table.data thead { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); }
            table.data, table.data tbody, table.data tr, table.data td { display: block; width: 100%; }
            .table-wrap { background: transparent; box-shadow: none; border-radius: 0; overflow: visible; }
            table.data tbody { display: grid; gap: 1rem; }
            table.data tr { background: var(--frozen); border-radius: var(--radius); box-shadow: var(--shadow); padding: .5rem 1rem; border-top: 6px solid var(--verdigris); }
            table.data tbody tr:hover { background: var(--frozen); }
            table.data td { display: flex; justify-content: space-between; align-items: center; gap: 1rem; border-top: 1px dashed var(--line); padding: .55rem 0; text-align: right; }
            table.data td:first-child { border-top: 0; }
            table.data td::before { content: attr(data-label); font-size: .78rem; font-weight: 700; color: var(--jet-70); text-align: left; flex: none; }
            table.data td.actions-cell { display: block; text-align: left; }
            table.data td.actions-cell::before { display: none; }
        }
        @media (max-width: 480px) {
            main { padding-top: 1.5rem; }
            .summary { gap: .6rem; }
            .stat { padding: .8rem; flex-direction: column; align-items: flex-start; gap: .5rem; }
            .rows .row { flex-direction: column; gap: .1rem; }
            .rows dd { text-align: left; }
            .rsection, .balance-strip { margin-left: .75rem; margin-right: .75rem; }
            .receipt-head, .meta, .receipt-foot { padding-left: .75rem; padding-right: .75rem; }
            .foot-actions, .foot-actions .btn, .page-head .btn, .row-actions .btn { width: 100%; }
        }
        @media (prefers-reduced-motion: reduce) { * { transition: none !important; } }

        /* ---------- Print: only the receipt, in plain black on white ---------- */
        @media print {
            body { background: #fff; }
            .topbar, .footer, .page-head, .summary, .no-print, .history { display: none !important; }
            main { padding: 0; max-width: none; }
            .receipt { box-shadow: none; border: 1px solid #999; border-top-width: 6px; background: #fff; }
            .rsection, .meta div { background: #f6f6f6; }
            .balance-strip { background: #fff; color: #000; border: 1px solid #000; }
            .balance-strip strong { color: #000; }
            .receipt-foot { display: none; }
        }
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
    <div class="page-head">
        <div>
            <h1>Transaction receipt &amp; history</h1>
            <p>View and print official receipts, and look back on every deal you have settled on CropDirect.</p>
        </div>
        <?php if ($selectedDeal): ?>
            <a class="btn btn-ghost" href="receipt.php">Back to all receipts</a>
        <?php endif; ?>
    </div>

    <?php if (!$deals->isEmpty()): ?>
        <section class="summary" aria-label="Transaction summary">
            <div class="stat">
                <span class="stat-icon"><?= $icons['receipt']; ?></span>
                <div><div class="stat-value"><?= $totalDeals; ?></div><div class="stat-label">Total transactions</div></div>
            </div>
            <div class="stat">
                <span class="stat-icon"><?= $icons['check']; ?></span>
                <div><div class="stat-value"><?= $settled; ?></div><div class="stat-label">Paid in full</div></div>
            </div>
            <div class="stat">
                <span class="stat-icon"><?= $icons['coin']; ?></span>
                <div><div class="stat-value">PHP <?= number_format($totalValue, 0); ?></div><div class="stat-label">Total contract value</div></div>
            </div>
            <div class="stat">
                <span class="stat-icon"><?= $icons['wallet']; ?></span>
                <div><div class="stat-value">PHP <?= number_format($totalPaidAll, 0); ?></div><div class="stat-label">Total paid</div></div>
            </div>
        </section>
    <?php endif; ?>

    <?php if ($selectedDeal): ?>
        <?php
            $cName = $selectedDeal->offer->listing->stock->cycle->crop->crop_name ?? 'Agricultural Crop';
            $grade = $selectedDeal->offer->listing->stock->quality_grade ?? 'Standard Grade';
            $buyer = $selectedDeal->offer->buyer;
            $farmer = $selectedDeal->offer->listing->stock->cycle->farmer;
            $qty = (float)($selectedDeal->offer->listing->quantity_kg ?? 0);
            $rate = (float)($selectedDeal->agree_price_per_kg ?: $selectedDeal->agreed_price_per_kg);
            $totalVal = $qty * $rate;
            $totalPaid = (float)$selectedDeal->payments->sum('amount');
            $inspection = $selectedDeal->dealInspections->last();
            $remaining = max(0, $totalVal - $totalPaid);
            $rStatus = $selectedDeal->status ?? 'completed';
            $rsc = status_class($rStatus);
        ?>
        <article class="receipt <?= $rsc; ?>" aria-label="Official transaction receipt">
            <div class="receipt-head">
                <div class="receipt-title">
                    <span class="receipt-icon"><?= $icons['receipt']; ?></span>
                    <div>
                        <h2>Official transaction receipt</h2>
                        <span class="muted">CropDirect &middot; Deal #<?= $selectedDeal->id; ?></span>
                    </div>
                </div>
                <span class="badge <?= $rsc; ?>"><?= htmlspecialchars(ucfirst((string)$rStatus), ENT_QUOTES, 'UTF-8'); ?></span>
            </div>

            <dl class="meta">
                <div><dt>Receipt reference</dt><dd>CD-REC-<?= str_pad((string)$selectedDeal->id, 6, '0', STR_PAD_LEFT); ?></dd></div>
                <div><dt>Transaction date</dt><dd><?= date('F d, Y'); ?></dd></div>
                <div><dt>Contract status</dt><dd><?= htmlspecialchars(ucfirst((string)$rStatus), ENT_QUOTES, 'UTF-8'); ?></dd></div>
            </dl>

            <section class="rsection" aria-label="Participating parties">
                <h3>Participating parties</h3>
                <dl class="rows">
                    <div class="row">
                        <dt>Seller / farm operator</dt>
                        <dd><?= htmlspecialchars($farmer->full_name ?? 'N/A', ENT_QUOTES, 'UTF-8'); ?><small><?= htmlspecialchars($farmer->email ?? '', ENT_QUOTES, 'UTF-8'); ?></small></dd>
                    </div>
                    <div class="row">
                        <dt>Buyer / verified bidder</dt>
                        <dd><?= htmlspecialchars($buyer->full_name ?? 'N/A', ENT_QUOTES, 'UTF-8'); ?><small><?= htmlspecialchars($buyer->email ?? '', ENT_QUOTES, 'UTF-8'); ?></small></dd>
                    </div>
                </dl>
            </section>

            <section class="rsection" aria-label="Product and sale specifications">
                <h3>Product &amp; sale specifications</h3>
                <dl class="rows">
                    <div class="row">
                        <dt>Item description</dt>
                        <dd><?= htmlspecialchars($cName, ENT_QUOTES, 'UTF-8'); ?> <span class="tag"><?= htmlspecialchars($grade, ENT_QUOTES, 'UTF-8'); ?></span></dd>
                    </div>
                    <div class="row"><dt>Volume</dt><dd><?= number_format($qty, 2); ?> kg</dd></div>
                    <div class="row"><dt>Agreed price</dt><dd>PHP <?= number_format($rate, 2); ?> / kg</dd></div>
                    <div class="row"><dt>Delivery date</dt><dd><?= htmlspecialchars((string)$selectedDeal->delivery_date, ENT_QUOTES, 'UTF-8'); ?></dd></div>
                    <div class="row">
                        <dt>Inspection result</dt>
                        <dd><?= $inspection ? (htmlspecialchars($inspection->inspection_status, ENT_QUOTES, 'UTF-8') . ' (Accepted: ' . ($inspection->accepted ? 'Yes' : 'No') . ')') : 'Completed verification'; ?></dd>
                    </div>
                    <div class="row total"><dt>Total gross amount</dt><dd>PHP <?= number_format($totalVal, 2); ?></dd></div>
                </dl>
            </section>

            <section class="rsection" aria-label="Payment breakdown">
                <h3>Payment breakdown</h3>
                <?php if ($selectedDeal->payments->isEmpty()): ?>
                    <p class="empty-note">No payment records found.</p>
                <?php else: ?>
                    <dl class="rows">
                        <?php foreach ($selectedDeal->payments as $idx => $p): ?>
                            <div class="row">
                                <dt><?= htmlspecialchars($p->payment_type ?? 'Payment', ENT_QUOTES, 'UTF-8'); ?><small style="display:block"><?= htmlspecialchars((string)$p->paid_at, ENT_QUOTES, 'UTF-8'); ?></small></dt>
                                <dd>PHP <?= number_format((float)$p->amount, 2); ?><small>via <?= htmlspecialchars($p->paid_in ?? 'PHP', ENT_QUOTES, 'UTF-8'); ?></small></dd>
                            </div>
                        <?php endforeach; ?>
                    </dl>
                <?php endif; ?>
                <dl class="rows" style="margin-top:.4rem">
                    <div class="row total"><dt>Total amount paid</dt><dd>PHP <?= number_format($totalPaid, 2); ?></dd></div>
                </dl>
            </section>

            <div class="balance-strip">
                <span>Remaining balance</span>
                <strong>PHP <?= number_format($remaining, 2); ?></strong>
            </div>

            <div class="receipt-foot no-print">
                <span class="muted">Keep this receipt for your records.</span>
                <div class="foot-actions">
                    <button type="button" class="btn btn-primary" onclick="window.print();"><?= $icons['print']; ?> Print official receipt</button>
                    <a class="btn btn-ghost" href="deal.php?id=<?= $selectedDeal->id; ?>">View full contract workspace</a>
                </div>
            </div>
        </article>
    <?php endif; ?>

    <div class="history">
        <h2 class="section-title">Completed deals &amp; transaction history</h2>
        <p class="section-sub">Historical record of finalized sales, verified shipments, and fulfilled bids.</p>

        <?php if ($deals->isEmpty()): ?>
            <section class="empty">
                <span class="stat-icon"><?= $icons['receipt']; ?></span>
                <h2>No transaction history yet</h2>
                <p>Once a deal is made, its receipt will be available here to view and print.</p>
            </section>
        <?php else: ?>
            <div class="table-wrap">
                <table class="data">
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
                                $cName = $d->offer->listing->stock->cycle->crop->crop_name ?? 'Crop';
                                $sName = $d->offer->listing->stock->cycle->farmer->full_name ?? 'Farmer';
                                $bName = $d->offer->buyer->full_name ?? 'Buyer';
                                $qty = (float)($d->offer->listing->quantity_kg ?? 0);
                                $rate = (float)($d->agree_price_per_kg ?: $d->agreed_price_per_kg);
                                $tot = $qty * $rate;
                                $paid = (float)$d->payments->sum('amount');
                                $rowStatus = $d->status ?? 'active';
                            ?>
                            <tr>
                                <td data-label="Deal" class="num">#<?= $d->id; ?></td>
                                <td data-label="Crop"><?= htmlspecialchars($cName, ENT_QUOTES, 'UTF-8'); ?></td>
                                <td data-label="Seller"><?= htmlspecialchars($sName, ENT_QUOTES, 'UTF-8'); ?></td>
                                <td data-label="Buyer"><?= htmlspecialchars($bName, ENT_QUOTES, 'UTF-8'); ?></td>
                                <td data-label="Volume"><?= number_format($qty, 2); ?> kg</td>
                                <td data-label="Rate / kg" class="num">PHP <?= number_format($rate, 2); ?></td>
                                <td data-label="Total value" class="num">PHP <?= number_format($tot, 2); ?></td>
                                <td data-label="Total paid" class="num">PHP <?= number_format($paid, 2); ?></td>
                                <td data-label="Status"><span class="badge <?= status_class($rowStatus); ?>"><?= htmlspecialchars(ucfirst((string)$rowStatus), ENT_QUOTES, 'UTF-8'); ?></span></td>
                                <td class="actions-cell">
                                    <div class="row-actions">
                                        <a class="btn btn-primary" href="receipt.php?deal_id=<?= $d->id; ?>">Generate receipt</a>
                                        <a class="btn btn-ghost" href="deal.php?id=<?= $d->id; ?>">Contract</a>
                                    </div>
                                </td>
                            </tr>
                        <?php endforeach; ?>
                    </tbody>
                </table>
            </div>
        <?php endif; ?>
    </div>
</main>

<footer class="footer">
    <div class="footer-inner">
        <span><strong>CropDirect</strong> Transaction Ledgers</span>
        <span>&copy; <?= date('Y'); ?> CropDirect. All rights reserved.</span>
    </div>
</footer>

</body>
</html>