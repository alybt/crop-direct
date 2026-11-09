<?php
require_once __DIR__ . '/init.php';

use App\Models\Deal;
use App\Models\Payment;
use App\Models\Stock;

$user = require_login('');
$dealId = isset($_GET['deal_id']) ? (int)$_GET['deal_id'] : 0;

// Handle Payment Submission
if (($_SERVER['REQUEST_METHOD'] ?? 'GET') === 'POST' && isset($_POST['action']) && $_POST['action'] === 'submit_payment') {
    $pDealId = (int)($_POST['deal_id'] ?? 0);
    $paymentType = trim($_POST['payment_type'] ?? 'Down Payment');
    $amount = (float)($_POST['amount'] ?? 0);
    $paidIn = trim($_POST['paid_in'] ?? 'PHP');

    $deal = Deal::with(['offer.listing.stock'])->find($pDealId);

    if (!$deal) {
        set_flash('error', "Invalid deal selected.");
    } elseif ($amount <= 0) {
        set_flash('error', "Please enter a valid payment amount.");
    } else {
        $farmerId = $deal->offer->listing->stock->cycle->farmer_id ?? null;
        $buyerId = $deal->offer->buyer_id ?? null;
        if ($user->role !== 'admin' && $user->id !== $buyerId && $user->id !== $farmerId) {
            set_flash('error', "Unauthorized to record payments for this deal.");
        } else {
            // Record payment
            Payment::create([
                'deal_id_local_id' => $deal->id,
                'payment_type' => $paymentType,
                'amount' => $amount,
                'paid_in' => $paidIn,
                'paid_at' => now(),
            ]);

            // Calculate updated totals
            $quantity = (float)($deal->offer->listing->quantity_kg ?? 0);
            $rate = (float)($deal->agree_price_per_kg ?: $deal->agreed_price_per_kg);
            $totalDealVal = $quantity * $rate;
            $totalPaidSoFar = (float)Payment::where('deal_id_local_id', $deal->id)->sum('amount');

            // If fully paid, mark completed and reduce stockpile
            if ($totalPaidSoFar >= $totalDealVal) {
                $deal->status = 'completed';
                $deal->save();

                // Deduct stock from stockpile
                $stock = $deal->offer->listing->stock ?? null;
                if ($stock) {
                    $stock->quantity_remaining_kg = max(0, (float)$stock->quantity_remaining_kg - $quantity);
                    $stock->save();
                }
                set_flash('success', "Payment of PHP " . number_format($amount, 2) . " received! Deal #{$deal->id} is fully paid and stock has been reduced from stockpile.");
            } else {
                if ($deal->status === 'pending' || $deal->status === 'confirmed') {
                    $deal->status = 'down_payment_received';
                    $deal->save();
                }
                set_flash('success', "Payment of PHP " . number_format($amount, 2) . " ({$paymentType}) recorded successfully!");
            }
        }
    }
    header("Location: payment.php" . ($pDealId ? "?deal_id={$pDealId}" : ''));
    exit;
}

// Fetch single deal for payment if deal_id is specified
$selectedDeal = null;
if ($dealId > 0) {
    $selectedDeal = Deal::with([
        'offer.buyer',
        'offer.listing.stock.cycle.crop',
        'offer.listing.stock.cycle.farmer',
        'payments'
    ])->find($dealId);
}

// Fetch all deals user is involved in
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
$allDeals = $query->get();

// Presentation helpers
function pay_status_class(?string $s): string {
    $s = strtolower((string)$s);
    if ($s === 'cancelled') return 'is-cancel';
    if ($s === 'completed') return 'is-done';
    if ($s === 'pending' || $s === 'confirmed' || $s === 'paused') return 'is-paused';
    return 'is-live';
}
function e($v): string { return htmlspecialchars((string)$v, ENT_QUOTES, 'UTF-8'); }
function status_label(?string $s): string { return strtoupper(str_replace('_', ' ', (string)($s ?: 'active'))); }

$icons = [
    'leaf'  => '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M11 20A7 7 0 0 1 9.8 6.1C15.5 5 17 4.5 19 2c1 2 2 4.2 2 8 0 5.5-4.8 10-10 10Z"/><path d="M2 21c0-3 1.9-5.5 6-7"/></svg>',
    'coin'  => '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M14.5 9a2.5 2.5 0 0 0-2.5-1.5c-1.4 0-2.5.8-2.5 2s1 1.7 2.5 2 2.5.8 2.5 2-1.1 2-2.5 2A2.7 2.7 0 0 1 9.5 14.5M12 6v1.5M12 16.5V18"/></svg>',
    'check' => '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="m8 12 3 3 5-6"/></svg>',
    'clock' => '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>',
    'list'  => '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/></svg>',
];
?>
<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>CropDirect - Payment Processing</title>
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
        .section-title { font-size: 1.5rem; margin: 2.25rem 0 .5rem; }
        .section-sub { margin: 0 0 1rem; color: var(--jet-70); }
        .crumb { display: inline-flex; align-items: center; gap: .4rem; margin-bottom: .75rem; font-weight: 700; font-size: .9rem; text-decoration: none; }
        .crumb:hover { color: var(--tangerine); }

        /* Buttons */
        .btn { display: inline-flex; align-items: center; justify-content: center; gap: .5rem; min-height: 44px; padding: .6rem 1.15rem; border: 0; border-radius: 12px; font: 700 .95rem/1 var(--font-body); text-decoration: none; cursor: pointer; transition: background .15s, transform .1s, box-shadow .15s; }
        .btn:active { transform: translateY(1px); }
        .btn-primary { background: var(--amber); color: var(--teal); box-shadow: 0 4px 0 rgba(11, 60, 73, .18); }
        .btn-primary:hover { background: var(--tangerine); color: var(--jet); }
        .btn-ghost { background: transparent; color: var(--teal); border: 2px solid var(--teal); }
        .btn-ghost:hover { background: var(--teal); color: var(--ivory); }
        .btn-sm { min-height: 40px; padding: .5rem .9rem; font-size: .88rem; border-radius: 10px; }

        /* Stats */
        .summary { display: grid; grid-template-columns: repeat(3, 1fr); gap: .9rem; margin-bottom: 1.5rem; }
        .stat { background: var(--frozen); border-radius: var(--radius); padding: 1rem 1.1rem; display: flex; align-items: center; gap: .85rem; min-width: 0; }
        .stat-icon { flex: none; width: 42px; height: 42px; display: grid; place-items: center; background: var(--ivory); color: var(--verdigris); border-radius: 12px; }
        .stat-value { font: 800 1.2rem/1.1 var(--font-head); color: var(--teal); overflow-wrap: anywhere; }
        .stat-label { font-size: .85rem; color: var(--jet-70); }

        /* Progress */
        .progress { height: 12px; border-radius: 999px; background: var(--ivory); overflow: hidden; }
        .progress > span { display: block; height: 100%; background: var(--verdigris); border-radius: 999px; }
        .progress-label { display: flex; justify-content: space-between; font-size: .82rem; color: var(--jet-70); margin-top: .35rem; }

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

        .metrics { display: grid; grid-template-columns: repeat(3, 1fr); gap: .6rem; margin: 0; }
        .metric { background: var(--ivory); border-radius: 12px; padding: .65rem .75rem; min-width: 0; }
        .metric dt { font-size: .76rem; color: var(--jet-70); margin: 0 0 .15rem; }
        .metric dd { margin: 0; font: 700 1.02rem/1.25 var(--font-head); color: var(--teal); overflow-wrap: anywhere; }
        .metric.total dd { color: var(--jet); }
        .metric.owed dd { color: var(--pink); }

        .card-actions { display: flex; gap: .6rem; flex-wrap: wrap; align-items: center; margin-top: auto; }

        .grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 1.25rem; }

        /* Forms */
        .form { display: grid; gap: .9rem; }
        .field { display: flex; flex-direction: column; gap: .3rem; min-width: 0; }
        .field label { font-size: .82rem; font-weight: 700; color: var(--teal); }
        .field input, .field select { width: 100%; min-height: 44px; padding: .55rem .75rem; font: 500 1rem var(--font-body); color: var(--jet); background: #fff; border: 2px solid rgba(11, 60, 73, .2); border-radius: 10px; }
        .field input:hover, .field select:hover { border-color: var(--verdigris); }
        .field input:focus, .field select:focus { outline: none; border-color: var(--teal); box-shadow: 0 0 0 3px rgba(255, 182, 39, .6); }
        .hint { font-size: .8rem; color: var(--jet-70); }
        .quick { display: flex; gap: .5rem; flex-wrap: wrap; }
        .chip { min-height: 36px; padding: .35rem .8rem; border: 2px solid var(--teal); border-radius: 999px; background: transparent; color: var(--teal); font: 700 .8rem var(--font-body); cursor: pointer; transition: background .15s, color .15s; }
        .chip:hover { background: var(--tangerine); border-color: var(--tangerine); color: var(--jet); }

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

        @media (max-width: 760px) { .grid { grid-template-columns: 1fr; } .summary { grid-template-columns: 1fr; } }
        @media (max-width: 480px) {
            main { padding-top: 1.5rem; }
            .metrics { grid-template-columns: 1fr 1fr; }
            .metric.total { grid-column: 1 / -1; }
            .card-actions .btn, .page-head .btn { width: 100%; }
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
    <?php if ($selectedDeal): ?>
        <?php
            $cName = $selectedDeal->offer->listing->stock->cycle->crop->crop_name ?? 'Crop';
            $qty = (float)($selectedDeal->offer->listing->quantity_kg ?? 0);
            $rate = (float)($selectedDeal->agree_price_per_kg ?: $selectedDeal->agreed_price_per_kg);
            $totalVal = $qty * $rate;
            $totalPaid = (float)$selectedDeal->payments->sum('amount');
            $balance = max(0, $totalVal - $totalPaid);
            $halfVal = round($totalVal * 0.5, 2);
            $pct = $totalVal > 0 ? min(100, round($totalPaid / $totalVal * 100)) : 0;
            $sc = pay_status_class($selectedDeal->status ?? 'active');
        ?>
        <a class="crumb" href="payment.php">&larr; All deals</a>

        <div class="page-head">
            <div>
                <h1>Payment for Deal #<?= $selectedDeal->id; ?></h1>
                <p>Record a down payment or settle the balance for <?= e($cName); ?>.</p>
            </div>
            <span class="badge <?= $sc; ?>"><?= e(status_label($selectedDeal->status ?? 'active')); ?></span>
        </div>

        <section class="summary" aria-label="Payment summary">
            <div class="stat">
                <span class="stat-icon"><?= $icons['coin']; ?></span>
                <div><div class="stat-value">PHP <?= number_format($totalVal, 2); ?></div><div class="stat-label">Total contract price</div></div>
            </div>
            <div class="stat">
                <span class="stat-icon"><?= $icons['check']; ?></span>
                <div><div class="stat-value">PHP <?= number_format($totalPaid, 2); ?></div><div class="stat-label">Paid to date</div></div>
            </div>
            <div class="stat">
                <span class="stat-icon"><?= $icons['clock']; ?></span>
                <div><div class="stat-value">PHP <?= number_format($balance, 2); ?></div><div class="stat-label">Outstanding balance</div></div>
            </div>
        </section>

        <section class="grid" aria-label="Payment form and breakdown">
            <article class="card <?= $sc; ?>">
                <div class="card-head">
                    <div class="crop-title">
                        <span class="crop-icon"><?= $icons['leaf']; ?></span>
                        <div>
                            <h2><?= e($cName); ?></h2>
                            <span class="muted">Contract breakdown</span>
                        </div>
                    </div>
                </div>
                <dl class="metrics">
                    <div class="metric"><dt>Quantity</dt><dd><?= number_format($qty, 2); ?> kg</dd></div>
                    <div class="metric"><dt>Rate</dt><dd>PHP <?= number_format($rate, 2); ?>/kg</dd></div>
                    <div class="metric total"><dt>Total</dt><dd>PHP <?= number_format($totalVal, 2); ?></dd></div>
                </dl>
                <div>
                    <div class="progress" role="progressbar" aria-valuenow="<?= $pct; ?>" aria-valuemin="0" aria-valuemax="100" aria-label="Payment progress"><span style="width:<?= $pct; ?>%"></span></div>
                    <div class="progress-label"><span><?= $pct; ?>% paid</span><span>PHP <?= number_format($balance, 2); ?> remaining</span></div>
                </div>
                <?php if ($balance <= 0): ?>
                    <p><span class="tag ok">Paid in full</span> This deal is fully settled. No balance is due.</p>
                    <div class="card-actions">
                        <a class="btn btn-primary" href="receipt.php?deal_id=<?= $selectedDeal->id; ?>">View official receipt</a>
                    </div>
                <?php endif; ?>
            </article>

            <?php if ($balance > 0): ?>
                <article class="card plain">
                    <div>
                        <h3>Record down payment or final payment</h3>
                    </div>
                    <form class="form" method="POST" action="payment.php">
                        <input type="hidden" name="action" value="submit_payment">
                        <input type="hidden" name="deal_id" value="<?= $selectedDeal->id; ?>">

                        <div class="field">
                            <label for="payment_type">Payment type</label>
                            <select id="payment_type" name="payment_type">
                                <?php if ($totalPaid == 0): ?>
                                    <option value="Down Payment">Down Payment (Initial Deposit)</option>
                                    <option value="Full Payment">Full Payment (100% Settle)</option>
                                <?php else: ?>
                                    <option value="Final Payment">Final Payment (Settle Outstanding Balance)</option>
                                    <option value="Partial Payment">Partial Payment</option>
                                <?php endif; ?>
                            </select>
                        </div>

                        <div class="field">
                            <label for="amount">Payment amount (PHP)</label>
                            <input type="number" id="amount" name="amount" step="0.01" min="1" max="<?= $balance; ?>" value="<?= $totalPaid == 0 ? $halfVal : $balance; ?>" inputmode="decimal" required>
                            <span class="hint">Suggested 50% down payment: PHP <?= number_format($halfVal, 2); ?> &middot; Remaining: PHP <?= number_format($balance, 2); ?></span>
                            <div class="quick">
                                <?php if ($totalPaid == 0): ?>
                                    <button type="button" class="chip" data-amount="<?= $halfVal; ?>">50% down</button>
                                <?php endif; ?>
                                <button type="button" class="chip" data-amount="<?= $balance; ?>">Full balance</button>
                            </div>
                        </div>

                        <div class="field">
                            <label for="paid_in">Payment method / channel</label>
                            <select id="paid_in" name="paid_in">
                                <option value="Bank Transfer">Bank Transfer (BDO / BPI / Landbank)</option>
                                <option value="GCash">GCash / Maya</option>
                                <option value="Cash">Cash on Delivery / Pickup</option>
                                <option value="Escrow Deposit">Platform Escrow Deposit</option>
                            </select>
                        </div>

                        <button type="submit" class="btn btn-primary">Submit &amp; confirm payment</button>
                    </form>
                </article>
            <?php else: ?>
                <article class="card is-done">
                    <div class="crop-title">
                        <span class="crop-icon"><?= $icons['check']; ?></span>
                        <h3>All settled</h3>
                    </div>
                    <p>Payments are complete and the stockpile has been updated. Keep the receipt for your records.</p>
                </article>
            <?php endif; ?>
        </section>

        <h2 class="section-title">Payment transactions</h2>
        <?php if ($selectedDeal->payments->isEmpty()): ?>
            <section class="empty">
                <span class="stat-icon"><?= $icons['coin']; ?></span>
                <h2>No payments yet</h2>
                <p>Payments recorded for this deal will appear here.</p>
            </section>
        <?php else: ?>
            <div class="table-wrap">
                <table>
                    <thead>
                        <tr><th>ID</th><th>Type</th><th>Amount</th><th>Method</th><th>Recorded</th></tr>
                    </thead>
                    <tbody>
                        <?php foreach ($selectedDeal->payments as $p): ?>
                            <tr>
                                <td>#<?= $p->id; ?></td>
                                <td><?= e($p->payment_type ?? 'N/A'); ?></td>
                                <td><strong>PHP <?= number_format((float)$p->amount, 2); ?></strong></td>
                                <td><?= e($p->paid_in ?? 'PHP'); ?></td>
                                <td><?= e($p->paid_at); ?></td>
                            </tr>
                        <?php endforeach; ?>
                    </tbody>
                </table>
            </div>
        <?php endif; ?>
    <?php else: ?>
        <div class="page-head">
            <div>
                <h1>Payments</h1>
                <p>Choose an ongoing transaction to record a down payment or finalize settlement.</p>
            </div>
        </div>
    <?php endif; ?>

    <h2 class="section-title"><?= $selectedDeal ? 'Select another deal' : 'Select deal for payment'; ?></h2>
    <p class="section-sub">Track what has been paid and what is still due across all your deals.</p>

    <?php if ($allDeals->isEmpty()): ?>
        <section class="empty">
            <span class="stat-icon"><?= $icons['list']; ?></span>
            <h2>No deals found</h2>
            <p>When a bid is accepted, the deal will show up here for payment.</p>
        </section>
    <?php else: ?>
        <section class="grid" aria-label="Your deals">
            <?php foreach ($allDeals as $d): ?>
                <?php
                    $dc = $d->offer->listing->stock->cycle->crop->crop_name ?? 'Crop';
                    $sName = $d->offer->listing->stock->cycle->farmer->full_name ?? 'Seller';
                    $bName = $d->offer->buyer->full_name ?? 'Buyer';
                    $dq = (float)($d->offer->listing->quantity_kg ?? 0);
                    $dr = (float)($d->agree_price_per_kg ?: $d->agreed_price_per_kg);
                    $tVal = $dq * $dr;
                    $paid = (float)$d->payments->sum('amount');
                    $bal = max(0, $tVal - $paid);
                    $dpct = $tVal > 0 ? min(100, round($paid / $tVal * 100)) : 0;
                    $dsc = pay_status_class($d->status ?? 'active');
                ?>
                <article class="card <?= $dsc; ?>">
                    <div class="card-head">
                        <div class="crop-title">
                            <span class="crop-icon"><?= $icons['leaf']; ?></span>
                            <div>
                                <h2><?= e($dc); ?></h2>
                                <span class="muted">Deal #<?= $d->id; ?></span>
                            </div>
                        </div>
                        <span class="badge <?= $dsc; ?>"><?= e(status_label($d->status ?? 'active')); ?></span>
                    </div>

                    <p class="muted" style="margin:0;">Seller: <strong><?= e($sName); ?></strong> &middot; Buyer: <strong><?= e($bName); ?></strong></p>

                    <dl class="metrics">
                        <div class="metric total"><dt>Total value</dt><dd>PHP <?= number_format($tVal, 2); ?></dd></div>
                        <div class="metric"><dt>Paid</dt><dd>PHP <?= number_format($paid, 2); ?></dd></div>
                        <div class="metric <?= $bal > 0 ? 'owed' : ''; ?>"><dt>Balance</dt><dd>PHP <?= number_format($bal, 2); ?></dd></div>
                    </dl>

                    <div>
                        <div class="progress" role="progressbar" aria-valuenow="<?= $dpct; ?>" aria-valuemin="0" aria-valuemax="100" aria-label="Payment progress"><span style="width:<?= $dpct; ?>%"></span></div>
                        <div class="progress-label"><span><?= $dpct; ?>% paid</span></div>
                    </div>

                    <div class="card-actions">
                        <a class="btn btn-sm btn-primary" href="payment.php?deal_id=<?= $d->id; ?>">Pay / Manage</a>
                        <a class="btn btn-sm btn-ghost" href="receipt.php?deal_id=<?= $d->id; ?>">Receipt</a>
                    </div>
                </article>
            <?php endforeach; ?>
        </section>
    <?php endif; ?>
</main>

<footer class="footer">
    <div class="footer-inner">
        <span><strong>CropDirect</strong> Financial Portal</span>
        <span>&copy; <?= date('Y'); ?> CropDirect. All rights reserved.</span>
    </div>
</footer>

<script>
    // Quick-fill buttons for the payment amount
    document.querySelectorAll('.chip[data-amount]').forEach(function (b) {
        b.addEventListener('click', function () {
            var i = document.getElementById('amount');
            if (i) { i.value = b.getAttribute('data-amount'); i.focus(); }
        });
    });
</script>
</body>
</html>