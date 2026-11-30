<?php
require_once __DIR__ . '/init.php';

use App\Models\Deal;
use App\Models\Payment;
use App\Models\Stock;

$user = require_login('');
$dealId = isset($_GET['deal_id']) ? (int)$_GET['deal_id'] : 0;

const PAY_TYPES   = ['Down Payment', 'Full Payment', 'Partial Payment', 'Final Payment'];
const PAY_METHODS = ['Bank Transfer', 'GCash', 'Cash', 'Escrow Deposit'];

/* ------------------------------------------------------------------
 * Helpers (prefixed so they can never collide with init.php helpers)
 * ------------------------------------------------------------------ */
function pay_e($v): string {
    return htmlspecialchars((string)$v, ENT_QUOTES, 'UTF-8');
}

function pay_status_class(?string $s): string {
    $s = strtolower((string)$s);
    if ($s === 'cancelled') return 'is-cancel';
    if ($s === 'completed') return 'is-done';
    if (in_array($s, ['pending', 'confirmed', 'paused'], true)) return 'is-paused';
    return 'is-live';
}

function pay_status_label(?string $s): string {
    return ucfirst(str_replace('_', ' ', strtolower((string)($s ?: 'active'))));
}

/** Quantity, rate, total, paid and balance for one deal. */
function pay_totals($deal): array {
    $qty   = (float)($deal->offer->listing->quantity_kg ?? 0);
    $rate  = (float)($deal->agree_price_per_kg ?: $deal->agreed_price_per_kg);
    $total = $qty * $rate;
    $paid  = (float)$deal->payments->sum('amount');
    $bal   = max(0, round($total - $paid, 2));
    $pct   = $total > 0 ? (int)min(100, floor($paid / $total * 100)) : 0;
    return compact('qty', 'rate', 'total', 'paid', 'bal', 'pct');
}

/** Admin, or the buyer / seller on this deal. */
function pay_can_access($deal, $user): bool {
    if ($user->role === 'admin') return true;
    $buyerId  = (int)($deal->offer->buyer_id ?? 0);
    $farmerId = (int)($deal->offer->listing->stock->cycle->farmer_id ?? 0);
    return (int)$user->id === $buyerId || (int)$user->id === $farmerId;
}

/* ------------------------------------------------------------------
 * POST: submit payment
 * ------------------------------------------------------------------ */
if (($_SERVER['REQUEST_METHOD'] ?? 'GET') === 'POST' && ($_POST['action'] ?? '') === 'submit_payment') {
    $pDealId     = (int)($_POST['deal_id'] ?? 0);
    $paymentType = trim((string)($_POST['payment_type'] ?? 'Down Payment'));
    $amount      = round((float)($_POST['amount'] ?? 0), 2);
    $paidIn      = trim((string)($_POST['paid_in'] ?? 'Bank Transfer'));

    $deal = Deal::with(['offer.listing.stock.cycle', 'payments'])->find($pDealId);

    if (!$deal) {
        set_flash('error', 'Invalid deal selected.');
    } elseif (!pay_can_access($deal, $user)) {
        set_flash('error', 'You are not allowed to record payments for this deal.');
    } elseif (strtolower((string)$deal->status) === 'cancelled') {
        set_flash('error', 'This deal was cancelled, so payments cannot be recorded.');
    } elseif ($amount <= 0) {
        set_flash('error', 'Please enter a valid payment amount.');
    } elseif (!in_array($paymentType, PAY_TYPES, true) || !in_array($paidIn, PAY_METHODS, true)) {
        set_flash('error', 'Please choose a valid payment type and method.');
    } else {
        $t = pay_totals($deal);

        if ($t['bal'] <= 0) {
            set_flash('error', 'This deal is already fully paid.');
        } elseif ($amount > $t['bal'] + 0.001) {
            set_flash('error', 'Amount exceeds the outstanding balance of PHP ' . number_format($t['bal'], 2) . '.');
        } else {
            Payment::create([
                'deal_id_local_id' => $deal->id,
                'payment_type'     => $paymentType,
                'amount'           => $amount,
                'paid_in'          => $paidIn,
                'paid_at'          => now(),
            ]);

            $totalPaidSoFar = (float)Payment::where('deal_id_local_id', $deal->id)->sum('amount');
            $isSettled = $totalPaidSoFar + 0.001 >= $t['total'];

            if ($isSettled && $deal->status !== 'completed') {
                // Mark completed and reduce stockpile once
                $deal->status = 'completed';
                $deal->save();

                $stock = $deal->offer->listing->stock ?? null;
                if ($stock) {
                    $stock->quantity_remaining_kg = max(0, (float)$stock->quantity_remaining_kg - $t['qty']);
                    $stock->save();
                }
                set_flash('success', 'Payment of PHP ' . number_format($amount, 2) . " received! Deal #{$deal->id} is fully paid and stock was reduced from the stockpile.");
            } else {
                if (in_array($deal->status, ['pending', 'confirmed'], true)) {
                    $deal->status = 'down_payment_received';
                    $deal->save();
                }
                set_flash('success', 'Payment of PHP ' . number_format($amount, 2) . " ({$paymentType}) recorded successfully!");
            }
        }
    }
    header('Location: payment.php' . ($pDealId ? "?deal_id={$pDealId}" : ''));
    exit;
}

/* ------------------------------------------------------------------
 * Data
 * ------------------------------------------------------------------ */
$with = [
    'offer.buyer',
    'offer.listing.stock.cycle.crop',
    'offer.listing.stock.cycle.farmer',
    'payments',
];

$selectedDeal = null;
if ($dealId > 0) {
    $found = Deal::with($with)->find($dealId);
    if ($found && pay_can_access($found, $user)) {
        $selectedDeal = $found;
    } else {
        set_flash('error', "Deal #{$dealId} was not found or you do not have access to it.");
        header('Location: payment.php');
        exit;
    }
}

$query = Deal::with($with)->orderBy('id', 'desc');
if ($user->role !== 'admin') {
    $query->whereHas('offer', function ($q) use ($user) {
        $q->where('buyer_id', $user->id)
          ->orWhereHas('listing.stock.cycle', function ($cq) use ($user) {
              $cq->where('farmer_id', $user->id);
          });
    });
}
$allDeals = $query->get();

// Overview figures
$overviewTotal = 0; $overviewPaid = 0; $overviewBal = 0;
foreach ($allDeals as $d) {
    $t = pay_totals($d);
    $overviewTotal += $t['total'];
    $overviewPaid  += $t['paid'];
    $overviewBal   += $t['bal'];
}

$icons = [
    'leaf'  => '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M11 20A7 7 0 0 1 9.8 6.1C15.5 5 17 4.5 19 2c1 2 2 4.2 2 8 0 5.5-4.8 10-10 10Z"/><path d="M2 21c0-3 1.9-5.5 6-7"/></svg>',
    'list'  => '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/></svg>',
    'check' => '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="m8 12 3 3 5-6"/></svg>',
    'clock' => '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>',
    'coin'  => '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M14.5 9a2.5 2.5 0 0 0-2.5-1.5c-1.4 0-2.5.8-2.5 2s1 1.7 2.5 2 2.5.8 2.5 2-1.1 2-2.5 2A2.7 2.7 0 0 1 9.5 14.5M12 6v1.5M12 16.5V18"/></svg>',
];
?>
<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>CropDirect - Payment Processing</title>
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

        /* Everything below is scoped to .pay and uses a pay- prefix, so it
           cannot clash with the global stylesheet that render_nav() loads. */
        .pay {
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
        .pay *, .pay *::before, .pay *::after { box-sizing: border-box; }
        .pay h2, .pay h3 { font-family: var(--font-head); color: var(--teal); line-height: 1.15; margin: 0; }
        .pay :focus-visible { outline: 3px solid var(--teal); outline-offset: 2px; border-radius: 6px; }

        /* Buttons */
        .pay-btn {
            display: inline-flex; align-items: center; justify-content: center; gap: .5rem;
            min-height: 44px; padding: .6rem 1.15rem;
            border: 0; border-radius: 12px;
            font: 700 .95rem/1 var(--font-body);
            text-decoration: none; cursor: pointer;
            transition: background .15s, transform .1s;
        }
        .pay-btn:active { transform: translateY(1px); }
        .pay-btn-primary { background: var(--amber); color: var(--teal); box-shadow: 0 4px 0 rgba(11, 60, 73, .18); }
        .pay-btn-ghost { background: transparent; color: var(--teal); border: 2px solid var(--teal); }
        .pay-btn-sm { min-height: 40px; padding: .5rem .9rem; font-size: .88rem; border-radius: 10px; }
        @media (hover: hover) {
            .pay-btn-primary:hover { background: var(--tangerine); color: var(--jet); }
            .pay-btn-ghost:hover { background: var(--teal); color: var(--ivory); }
        }

        /* Section headings */
        .pay-title { font-size: 1.5rem; margin: 2rem 0 .4rem; }
        .pay-sub { margin: 0 0 1rem; color: var(--jet-70); }

        /* Summary */
        .pay-summary { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: .9rem; margin-bottom: 1.5rem; }
        .pay-stat { background: var(--frozen); border-radius: var(--radius); padding: 1rem 1.1rem; display: flex; align-items: center; gap: .85rem; min-width: 0; }
        .pay-stat-icon { flex: none; width: 42px; height: 42px; display: grid; place-items: center; background: var(--ivory); color: var(--verdigris); border-radius: 12px; }
        .pay-stat-icon.warm { color: var(--tangerine); }
        .pay-stat-value { font: 800 1.25rem/1.1 var(--font-head); color: var(--teal); overflow-wrap: anywhere; }
        .pay-stat-label { font-size: .85rem; color: var(--jet-70); }

        /* Cards */
        .pay-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 1.25rem; }
        .pay-card {
            background: var(--frozen); border-radius: var(--radius); box-shadow: var(--shadow);
            padding: 1.25rem; display: flex; flex-direction: column; gap: 1rem;
            border-top: 6px solid var(--verdigris); min-width: 0; margin: 0;
        }
        .pay-card.is-paused { border-top-color: var(--tangerine); }
        .pay-card.is-done { border-top-color: var(--teal); }
        .pay-card.is-cancel { border-top-color: var(--pink); }
        .pay-card.plain { border-top-color: var(--amber); }
        .pay-card h3 { font-size: 1.25rem; }
        .pay-card > p { margin: 0; color: var(--jet-70); font-size: .95rem; }

        .pay-card-head { display: flex; justify-content: space-between; align-items: flex-start; gap: .75rem; }
        .pay-crop { display: flex; align-items: center; gap: .7rem; min-width: 0; }
        .pay-crop-icon { flex: none; width: 46px; height: 46px; display: grid; place-items: center; border-radius: 14px; background: var(--ivory); color: var(--verdigris); }
        .pay-crop h2, .pay-crop h3 { font-size: 1.3rem; overflow-wrap: anywhere; }
        .pay-id { font-size: .82rem; color: var(--jet-70); }
        .pay-parties { margin: 0; font-size: .9rem; color: var(--jet-70); }
        .pay-parties strong { color: var(--jet); }

        .pay-badge {
            display: inline-flex; align-items: center; gap: .4rem;
            padding: .3rem .7rem; border-radius: 999px;
            font-size: .78rem; font-weight: 700;
            background: var(--ivory); color: var(--teal); white-space: nowrap;
        }
        .pay-badge::before { content: ""; width: 8px; height: 8px; border-radius: 50%; background: currentColor; }
        .pay-badge.is-live::before { background: var(--verdigris); }
        .pay-badge.is-paused::before { background: var(--tangerine); }
        .pay-badge.is-done::before { background: var(--teal); }
        .pay-badge.is-cancel::before { background: var(--pink); }

        .pay-tag { display: inline-block; padding: .2rem .6rem; border-radius: 8px; background: var(--pink); color: var(--jet); font-size: .78rem; font-weight: 700; }
        .pay-tag.ok { background: var(--verdigris); }

        .pay-metrics { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: .6rem; margin: 0; }
        .pay-metric { background: var(--ivory); border-radius: 12px; padding: .65rem .75rem; min-width: 0; }
        .pay-metric dt { font-size: .76rem; color: var(--jet-70); margin: 0 0 .15rem; }
        .pay-metric dd { margin: 0; font: 700 1.02rem/1.25 var(--font-head); color: var(--teal); overflow-wrap: anywhere; }
        .pay-metric.total dd { color: var(--jet); }
        .pay-metric.owed { box-shadow: inset 4px 0 0 var(--pink); }

        .pay-progress { height: 12px; border-radius: 999px; background: var(--ivory); overflow: hidden; }
        .pay-progress > span { display: block; height: 100%; background: var(--verdigris); border-radius: 999px; }
        .pay-progress-label { display: flex; justify-content: space-between; gap: .5rem; font-size: .82rem; color: var(--jet-70); margin-top: .35rem; }

        .pay-actions { display: flex; gap: .6rem; flex-wrap: wrap; align-items: center; margin-top: auto; }

        /* Form */
        .pay-form { display: grid; gap: .9rem; margin: 0; }
        .pay-field { display: flex; flex-direction: column; gap: .3rem; min-width: 0; }
        .pay-field label { font-size: .82rem; font-weight: 700; color: var(--teal); margin: 0; }
        .pay-field input, .pay-field select {
            width: 100%; min-height: 44px; padding: .55rem .75rem; margin: 0;
            font: 500 1rem var(--font-body); color: var(--jet);
            background: #fff; border: 2px solid rgba(11, 60, 73, .2); border-radius: 10px;
        }
        @media (hover: hover) { .pay-field input:hover, .pay-field select:hover { border-color: var(--verdigris); } }
        .pay-field input:focus, .pay-field select:focus { outline: none; border-color: var(--teal); box-shadow: 0 0 0 3px rgba(255, 182, 39, .6); }
        .pay-hint { font-size: .8rem; color: var(--jet-70); }
        .pay-quick { display: flex; gap: .5rem; flex-wrap: wrap; }
        .pay-chip {
            min-height: 40px; padding: .35rem .9rem; border: 2px solid var(--teal); border-radius: 999px;
            background: transparent; color: var(--teal); font: 700 .82rem var(--font-body); cursor: pointer;
            transition: background .15s, color .15s;
        }
        @media (hover: hover) { .pay-chip:hover { background: var(--tangerine); border-color: var(--tangerine); color: var(--jet); } }

        /* Table */
        .pay-table-wrap { overflow-x: auto; background: var(--frozen); border-radius: var(--radius); box-shadow: var(--shadow); }
        .pay-table { width: 100%; border-collapse: collapse; min-width: 540px; margin: 0; }
        .pay-table th { text-align: left; font: 700 .78rem var(--font-body); text-transform: uppercase; letter-spacing: .04em; color: var(--ivory); background: var(--teal); padding: .75rem 1rem; border: 0; }
        .pay-table td { padding: .75rem 1rem; border: 0; border-top: 1px solid var(--line); vertical-align: top; background: transparent; }
        .pay-table tbody tr:nth-child(even) td { background: rgba(255, 244, 224, .55); }

        /* Empty */
        .pay-empty { background: var(--frozen); border-radius: var(--radius); padding: 3rem 1.5rem; text-align: center; }
        .pay-empty .pay-stat-icon { margin: 0 auto 1rem; width: 60px; height: 60px; }
        .pay-empty h2 { font-size: 1.5rem; margin-bottom: .5rem; }
        .pay-empty p { margin: 0 auto; max-width: 42ch; color: var(--jet-70); }

        /* Responsive */
        @media (max-width: 1023px) { .pay-summary { grid-template-columns: repeat(3, minmax(0, 1fr)); } }
        @media (max-width: 760px) {
            .pay-grid { grid-template-columns: 1fr; }
            .pay-summary { grid-template-columns: 1fr; }
        }
        @media (max-width: 640px) {
            .pay-metrics { grid-template-columns: 1fr 1fr; }
            .pay-metric.total { grid-column: 1 / -1; }
            .pay-actions, .pay-actions .pay-btn, .pay-form .pay-btn { width: 100%; }
        }
        @media (prefers-reduced-motion: reduce) { .pay * { transition: none !important; } }
    </style>
</head>
<body>
    <?php render_nav(''); ?>

    <div class="dashboard-header">
        <?php if ($selectedDeal): ?>
            <h1>Payment for Deal #<?= (int)$selectedDeal->id; ?></h1>
            <p class="subtitle">Record a down payment or settle the balance for this deal.</p>
        <?php else: ?>
            <h1>Payments</h1>
            <p class="subtitle">Choose an ongoing transaction to record a down payment or finalize settlement.</p>
        <?php endif; ?>
    </div>

    <!-- Navigation Bar (same pattern as my_listings.php) -->
    <div class="page-navigation-bar">
        <a href="index.php" class="btn-sm secondary">&larr; Back to Dashboard</a>
        <?php if ($selectedDeal): ?>
            <a href="payment.php" class="btn-sm">All Deals</a>
            <a href="receipt.php?deal_id=<?= (int)$selectedDeal->id; ?>" class="btn-primary-sm">View Receipt</a>
        <?php endif; ?>
    </div>

    <div class="pay">
    <?php if ($selectedDeal): ?>
        <?php
            $t        = pay_totals($selectedDeal);
            $cName    = $selectedDeal->offer->listing->stock->cycle->crop->crop_name ?? 'Crop';
            $sc       = pay_status_class($selectedDeal->status ?? 'active');
            $isCancel = strtolower((string)$selectedDeal->status) === 'cancelled';
            $halfVal  = round($t['total'] * 0.5, 2);
            $firstPay = $t['paid'] <= 0;
            $balStr   = number_format($t['bal'], 2, '.', '');
            $halfStr  = number_format(min($halfVal, $t['bal']), 2, '.', '');
        ?>

        <section class="pay-summary" aria-label="Payment summary">
            <div class="pay-stat">
                <span class="pay-stat-icon"><?= $icons['coin']; ?></span>
                <div><div class="pay-stat-value">PHP <?= number_format($t['total'], 2); ?></div><div class="pay-stat-label">Total contract price</div></div>
            </div>
            <div class="pay-stat">
                <span class="pay-stat-icon"><?= $icons['check']; ?></span>
                <div><div class="pay-stat-value">PHP <?= number_format($t['paid'], 2); ?></div><div class="pay-stat-label">Paid to date</div></div>
            </div>
            <div class="pay-stat">
                <span class="pay-stat-icon warm"><?= $icons['clock']; ?></span>
                <div><div class="pay-stat-value">PHP <?= number_format($t['bal'], 2); ?></div><div class="pay-stat-label">Outstanding balance</div></div>
            </div>
        </section>

        <section class="pay-grid" aria-label="Contract and payment form">
            <article class="pay-card <?= $sc; ?>">
                <div class="pay-card-head">
                    <div class="pay-crop">
                        <span class="pay-crop-icon"><?= $icons['leaf']; ?></span>
                        <div>
                            <h2><?= pay_e($cName); ?></h2>
                            <span class="pay-id">Contract breakdown</span>
                        </div>
                    </div>
                    <span class="pay-badge <?= $sc; ?>"><?= pay_e(pay_status_label($selectedDeal->status)); ?></span>
                </div>

                <dl class="pay-metrics">
                    <div class="pay-metric"><dt>Quantity</dt><dd><?= number_format($t['qty'], 2); ?> kg</dd></div>
                    <div class="pay-metric"><dt>Rate</dt><dd>PHP <?= number_format($t['rate'], 2); ?>/kg</dd></div>
                    <div class="pay-metric total"><dt>Total</dt><dd>PHP <?= number_format($t['total'], 2); ?></dd></div>
                </dl>

                <div>
                    <div class="pay-progress" role="progressbar" aria-valuenow="<?= $t['pct']; ?>" aria-valuemin="0" aria-valuemax="100" aria-label="Payment progress"><span style="width: <?= $t['pct']; ?>%"></span></div>
                    <div class="pay-progress-label"><span><?= $t['pct']; ?>% paid</span><span>PHP <?= number_format($t['bal'], 2); ?> remaining</span></div>
                </div>

                <?php if ($t['bal'] <= 0): ?>
                    <p><span class="pay-tag ok">Paid in full</span> This deal is fully settled. No balance is due.</p>
                    <div class="pay-actions">
                        <a class="pay-btn pay-btn-primary" href="receipt.php?deal_id=<?= (int)$selectedDeal->id; ?>">View official receipt</a>
                    </div>
                <?php endif; ?>
            </article>

            <?php if ($isCancel): ?>
                <article class="pay-card is-cancel">
                    <h3>Payments closed</h3>
                    <p>This deal was cancelled, so no further payments can be recorded.</p>
                </article>
            <?php elseif ($t['bal'] > 0): ?>
                <article class="pay-card plain">
                    <h3>Record down payment or final payment</h3>
                    <form class="pay-form" method="POST" action="payment.php">
                        <input type="hidden" name="action" value="submit_payment">
                        <input type="hidden" name="deal_id" value="<?= (int)$selectedDeal->id; ?>">

                        <div class="pay-field">
                            <label for="payment_type">Payment type</label>
                            <select id="payment_type" name="payment_type">
                                <?php if ($firstPay): ?>
                                    <option value="Down Payment">Down Payment (initial deposit)</option>
                                    <option value="Full Payment">Full Payment (100% settle)</option>
                                <?php else: ?>
                                    <option value="Final Payment">Final Payment (settle outstanding balance)</option>
                                    <option value="Partial Payment">Partial Payment</option>
                                <?php endif; ?>
                            </select>
                        </div>

                        <div class="pay-field">
                            <label for="amount">Payment amount (PHP)</label>
                            <input type="number" id="amount" name="amount" step="0.01" min="0.01" max="<?= $balStr; ?>" value="<?= $firstPay ? $halfStr : $balStr; ?>" inputmode="decimal" required>
                            <span class="pay-hint">
                                <?php if ($firstPay): ?>Suggested 50% down payment: PHP <?= number_format($halfVal, 2); ?> &middot; <?php endif; ?>
                                Remaining: PHP <?= number_format($t['bal'], 2); ?>
                            </span>
                            <div class="pay-quick">
                                <?php if ($firstPay): ?>
                                    <button type="button" class="pay-chip" data-amount="<?= $halfStr; ?>">50% down</button>
                                <?php endif; ?>
                                <button type="button" class="pay-chip" data-amount="<?= $balStr; ?>">Full balance</button>
                            </div>
                        </div>

                        <div class="pay-field">
                            <label for="paid_in">Payment method / channel</label>
                            <select id="paid_in" name="paid_in">
                                <option value="Bank Transfer">Bank Transfer (BDO / BPI / Landbank)</option>
                                <option value="GCash">GCash / Maya</option>
                                <option value="Cash">Cash on Delivery / Pickup</option>
                                <option value="Escrow Deposit">Platform Escrow Deposit</option>
                            </select>
                        </div>

                        <button type="submit" class="pay-btn pay-btn-primary">Submit &amp; confirm payment</button>
                    </form>
                </article>
            <?php else: ?>
                <article class="pay-card is-done">
                    <div class="pay-crop">
                        <span class="pay-crop-icon"><?= $icons['check']; ?></span>
                        <h3>All settled</h3>
                    </div>
                    <p>Payments are complete and the stockpile has been updated. Keep the receipt for your records.</p>
                </article>
            <?php endif; ?>
        </section>

        <h2 class="pay-title">Payment transactions</h2>
        <?php if ($selectedDeal->payments->isEmpty()): ?>
            <section class="pay-empty">
                <span class="pay-stat-icon"><?= $icons['coin']; ?></span>
                <h2>No payments yet</h2>
                <p>Payments recorded for this deal will appear here.</p>
            </section>
        <?php else: ?>
            <div class="pay-table-wrap">
                <table class="pay-table">
                    <thead>
                        <tr><th>ID</th><th>Type</th><th>Amount</th><th>Method</th><th>Recorded</th></tr>
                    </thead>
                    <tbody>
                        <?php foreach ($selectedDeal->payments as $p): ?>
                            <tr>
                                <td>#<?= (int)$p->id; ?></td>
                                <td><?= pay_e($p->payment_type ?? 'N/A'); ?></td>
                                <td><strong>PHP <?= number_format((float)$p->amount, 2); ?></strong></td>
                                <td><?= pay_e($p->paid_in ?? 'N/A'); ?></td>
                                <td><?= pay_e($p->paid_at); ?></td>
                            </tr>
                        <?php endforeach; ?>
                    </tbody>
                </table>
            </div>
        <?php endif; ?>
    <?php else: ?>
        <?php if (!$allDeals->isEmpty()): ?>
            <section class="pay-summary" aria-label="All deals summary">
                <div class="pay-stat">
                    <span class="pay-stat-icon"><?= $icons['list']; ?></span>
                    <div><div class="pay-stat-value">PHP <?= number_format($overviewTotal, 2); ?></div><div class="pay-stat-label">Total deal value (<?= $allDeals->count(); ?> deals)</div></div>
                </div>
                <div class="pay-stat">
                    <span class="pay-stat-icon"><?= $icons['check']; ?></span>
                    <div><div class="pay-stat-value">PHP <?= number_format($overviewPaid, 2); ?></div><div class="pay-stat-label">Paid to date</div></div>
                </div>
                <div class="pay-stat">
                    <span class="pay-stat-icon warm"><?= $icons['clock']; ?></span>
                    <div><div class="pay-stat-value">PHP <?= number_format($overviewBal, 2); ?></div><div class="pay-stat-label">Outstanding balance</div></div>
                </div>
            </section>
        <?php endif; ?>
    <?php endif; ?>

        <h2 class="pay-title"><?= $selectedDeal ? 'Select another deal' : 'Select deal for payment'; ?></h2>
        <p class="pay-sub">Track what has been paid and what is still due across all your deals.</p>

        <?php if ($allDeals->isEmpty()): ?>
            <section class="pay-empty">
                <span class="pay-stat-icon"><?= $icons['list']; ?></span>
                <h2>No deals found</h2>
                <p>When a bid is accepted, the deal will show up here for payment.</p>
            </section>
        <?php else: ?>
            <section class="pay-grid" aria-label="Your deals">
                <?php foreach ($allDeals as $d): ?>
                    <?php
                        $dt   = pay_totals($d);
                        $dc   = $d->offer->listing->stock->cycle->crop->crop_name ?? 'Crop';
                        $sNm  = $d->offer->listing->stock->cycle->farmer->full_name ?? 'Seller';
                        $bNm  = $d->offer->buyer->full_name ?? 'Buyer';
                        $dsc  = pay_status_class($d->status ?? 'active');
                    ?>
                    <article class="pay-card <?= $dsc; ?>">
                        <div class="pay-card-head">
                            <div class="pay-crop">
                                <span class="pay-crop-icon"><?= $icons['leaf']; ?></span>
                                <div>
                                    <h3><?= pay_e($dc); ?></h3>
                                    <span class="pay-id">Deal #<?= (int)$d->id; ?></span>
                                </div>
                            </div>
                            <span class="pay-badge <?= $dsc; ?>"><?= pay_e(pay_status_label($d->status)); ?></span>
                        </div>

                        <p class="pay-parties">Seller: <strong><?= pay_e($sNm); ?></strong> &middot; Buyer: <strong><?= pay_e($bNm); ?></strong></p>

                        <dl class="pay-metrics">
                            <div class="pay-metric total"><dt>Total value</dt><dd>PHP <?= number_format($dt['total'], 2); ?></dd></div>
                            <div class="pay-metric"><dt>Paid</dt><dd>PHP <?= number_format($dt['paid'], 2); ?></dd></div>
                            <div class="pay-metric <?= $dt['bal'] > 0 ? 'owed' : ''; ?>"><dt>Balance</dt><dd>PHP <?= number_format($dt['bal'], 2); ?></dd></div>
                        </dl>

                        <div>
                            <div class="pay-progress" role="progressbar" aria-valuenow="<?= $dt['pct']; ?>" aria-valuemin="0" aria-valuemax="100" aria-label="Payment progress"><span style="width: <?= $dt['pct']; ?>%"></span></div>
                            <div class="pay-progress-label"><span><?= $dt['pct']; ?>% paid</span></div>
                        </div>

                        <div class="pay-actions">
                            <a class="pay-btn pay-btn-sm pay-btn-primary" href="payment.php?deal_id=<?= (int)$d->id; ?>">Pay / Manage</a>
                            <a class="pay-btn pay-btn-sm pay-btn-ghost" href="receipt.php?deal_id=<?= (int)$d->id; ?>">Receipt</a>
                        </div>
                    </article>
                <?php endforeach; ?>
            </section>
        <?php endif; ?>
    </div>

    <footer class="site-footer">
        <p><small>&copy; <?= date('Y'); ?> CropDirect Financial Portal</small></p>
    </footer>

    <script>
        // Quick-fill buttons for the payment amount
        document.querySelectorAll('.pay-chip[data-amount]').forEach(function (b) {
            b.addEventListener('click', function () {
                var i = document.getElementById('amount');
                if (i) { i.value = b.getAttribute('data-amount'); i.focus(); }
            });
        });
    </script>
    </main></div>
</body>
</html>