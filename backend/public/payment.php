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
?>
<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <title>CropDirect - Payment Processing</title>
</head>
<body>
    <h1>CropDirect Payment Processing</h1>
    <?php render_nav(''); ?>

    <?php if ($selectedDeal): ?>
        <?php
            $cName = $selectedDeal->offer->listing->stock->cycle->crop->crop_name ?? 'Crop';
            $qty = (float)($selectedDeal->offer->listing->quantity_kg ?? 0);
            $rate = (float)($selectedDeal->agree_price_per_kg ?: $selectedDeal->agreed_price_per_kg);
            $totalVal = $qty * $rate;
            $totalPaid = (float)$selectedDeal->payments->sum('amount');
            $balance = max(0, $totalVal - $totalPaid);
            $halfVal = round($totalVal * 0.5, 2);
        ?>
        <h2>Process Payment for Deal #<?= $selectedDeal->id; ?> (<?= htmlspecialchars($cName, ENT_QUOTES, 'UTF-8'); ?>)</h2>
        <table border="1" cellpadding="6" cellspacing="0">
            <tr>
                <td><strong>Total Contract Price:</strong></td>
                <td>PHP <?= number_format($totalVal, 2); ?> (<?= number_format($qty, 2); ?> kg @ PHP <?= number_format($rate, 2); ?>/kg)</td>
            </tr>
            <tr>
                <td><strong>Total Paid to Date:</strong></td>
                <td>PHP <?= number_format($totalPaid, 2); ?></td>
            </tr>
            <tr>
                <td><strong>Outstanding Balance:</strong></td>
                <td><strong>PHP <?= number_format($balance, 2); ?></strong></td>
            </tr>
            <tr>
                <td><strong>Deal Status:</strong></td>
                <td><?= strtoupper(htmlspecialchars($selectedDeal->status ?? 'ACTIVE', ENT_QUOTES, 'UTF-8')); ?></td>
            </tr>
        </table>

        <?php if ($balance > 0): ?>
            <h3>Record Down Payment or Final Payment</h3>
            <form method="POST" action="payment.php">
                <input type="hidden" name="action" value="submit_payment">
                <input type="hidden" name="deal_id" value="<?= $selectedDeal->id; ?>">

                <p>
                    <label for="payment_type">Payment Type:</label><br>
                    <select id="payment_type" name="payment_type">
                        <?php if ($totalPaid == 0): ?>
                            <option value="Down Payment">Down Payment (Initial Deposit)</option>
                            <option value="Full Payment">Full Payment (100% Settle)</option>
                        <?php else: ?>
                            <option value="Final Payment">Final Payment (Settle Outstanding Balance)</option>
                            <option value="Partial Payment">Partial Payment</option>
                        <?php endif; ?>
                    </select>
                </p>

                <p>
                    <label for="amount">Payment Amount (PHP):</label><br>
                    <input type="number" id="amount" name="amount" step="0.01" min="1" max="<?= $balance; ?>" value="<?= $totalPaid == 0 ? $halfVal : $balance; ?>" required>
                    <br>
                    <small>Suggested 50% Down Payment: PHP <?= number_format($halfVal, 2); ?> | Remaining Balance: PHP <?= number_format($balance, 2); ?></small>
                </p>

                <p>
                    <label for="paid_in">Payment Method / Channel:</label><br>
                    <select id="paid_in" name="paid_in">
                        <option value="Bank Transfer">Bank Transfer (BDO / BPI / Landbank)</option>
                        <option value="GCash">GCash / Maya</option>
                        <option value="Cash">Cash on Delivery / Pickup</option>
                        <option value="Escrow Deposit">Platform Escrow Deposit</option>
                    </select>
                </p>

                <p>
                    <button type="submit">Submit & Confirm Payment</button>
                </p>
            </form>
        <?php else: ?>
            <p><strong>This deal has been fully settled and paid in full. No remaining balance due.</strong></p>
            <p><a href="receipt.php?deal_id=<?= $selectedDeal->id; ?>">View Official Receipt & Transaction Record</a></p>
        <?php endif; ?>

        <hr>
        <h3>Payment Transactions for Deal #<?= $selectedDeal->id; ?></h3>
        <?php if ($selectedDeal->payments->isEmpty()): ?>
            <p>No payments recorded yet for this deal.</p>
        <?php else: ?>
            <table border="1" cellpadding="6" cellspacing="0">
                <thead>
                    <tr>
                        <th>Payment ID</th>
                        <th>Type</th>
                        <th>Amount</th>
                        <th>Method</th>
                        <th>Recorded Date</th>
                    </tr>
                </thead>
                <tbody>
                    <?php foreach ($selectedDeal->payments as $p): ?>
                        <tr>
                            <td>#<?= $p->id; ?></td>
                            <td><?= htmlspecialchars($p->payment_type ?? 'N/A', ENT_QUOTES, 'UTF-8'); ?></td>
                            <td>PHP <?= number_format((float)$p->amount, 2); ?></td>
                            <td><?= htmlspecialchars($p->paid_in ?? 'PHP', ENT_QUOTES, 'UTF-8'); ?></td>
                            <td><?= htmlspecialchars((string)$p->paid_at, ENT_QUOTES, 'UTF-8'); ?></td>
                        </tr>
                    <?php endforeach; ?>
                </tbody>
            </table>
        <?php endif; ?>

        <hr>
    <?php endif; ?>

    <h2>Select Deal for Payment</h2>
    <p>Choose an ongoing transaction to record a down payment or finalize settlement:</p>
    <table border="1" cellpadding="6" cellspacing="0">
        <thead>
            <tr>
                <th>Deal ID</th>
                <th>Crop</th>
                <th>Seller</th>
                <th>Buyer</th>
                <th>Total Value</th>
                <th>Paid</th>
                <th>Balance</th>
                <th>Status</th>
                <th>Action</th>
            </tr>
        </thead>
        <tbody>
            <?php foreach ($allDeals as $d): ?>
                <?php
                    $cName = $d->offer->listing->stock->cycle->crop->crop_name ?? 'Crop';
                    $sName = $d->offer->listing->stock->cycle->farmer->full_name ?? 'Seller';
                    $bName = $d->offer->buyer->full_name ?? 'Buyer';
                    $qty = (float)($d->offer->listing->quantity_kg ?? 0);
                    $rate = (float)($d->agree_price_per_kg ?: $d->agreed_price_per_kg);
                    $tVal = $qty * $rate;
                    $paid = (float)$d->payments->sum('amount');
                    $bal = max(0, $tVal - $paid);
                ?>
                <tr>
                    <td>#<?= $d->id; ?></td>
                    <td><?= htmlspecialchars($cName, ENT_QUOTES, 'UTF-8'); ?></td>
                    <td><?= htmlspecialchars($sName, ENT_QUOTES, 'UTF-8'); ?></td>
                    <td><?= htmlspecialchars($bName, ENT_QUOTES, 'UTF-8'); ?></td>
                    <td>PHP <?= number_format($tVal, 2); ?></td>
                    <td>PHP <?= number_format($paid, 2); ?></td>
                    <td>PHP <?= number_format($bal, 2); ?></td>
                    <td><?= strtoupper(htmlspecialchars($d->status ?? 'ACTIVE', ENT_QUOTES, 'UTF-8')); ?></td>
                    <td>
                        <a href="payment.php?deal_id=<?= $d->id; ?>">Pay / Manage</a> | 
                        <a href="receipt.php?deal_id=<?= $d->id; ?>">Receipt</a>
                    </td>
                </tr>
            <?php endforeach; ?>
        </tbody>
    </table>

    <hr>
    <p><small>&copy; <?= date('Y'); ?> CropDirect Financial Portal</small></p>
</body>
</html>
