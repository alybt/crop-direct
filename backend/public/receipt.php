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
?>
<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <title>CropDirect - Transaction Receipt & History</title>
</head>
<body>
    <h1>Transaction Receipt & History</h1>
    <?php render_nav(''); ?>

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
        ?>
        <fieldset>
            <legend><strong>OFFICIAL TRANSACTION RECEIPT</strong></legend>

            <p>
                <strong>Receipt Ref:</strong> CD-REC-<?= str_pad((string)$selectedDeal->id, 6, '0', STR_PAD_LEFT); ?><br>
                <strong>Transaction Date:</strong> <?= date('F d, Y'); ?><br>
                <strong>Contract Status:</strong> <?= strtoupper(htmlspecialchars($selectedDeal->status ?? 'COMPLETED', ENT_QUOTES, 'UTF-8')); ?>
            </p>
            <hr>

            <table border="1" cellpadding="6" cellspacing="0">
                <tr>
                    <td colspan="2"><strong>1. PARTICIPATING PARTIES</strong></td>
                </tr>
                <tr>
                    <td><strong>Seller / Farm Operator:</strong></td>
                    <td><?= htmlspecialchars($farmer->full_name ?? 'N/A', ENT_QUOTES, 'UTF-8'); ?> (<?= htmlspecialchars($farmer->email ?? '', ENT_QUOTES, 'UTF-8'); ?>)</td>
                </tr>
                <tr>
                    <td><strong>Buyer / Verified Bidder:</strong></td>
                    <td><?= htmlspecialchars($buyer->full_name ?? 'N/A', ENT_QUOTES, 'UTF-8'); ?> (<?= htmlspecialchars($buyer->email ?? '', ENT_QUOTES, 'UTF-8'); ?>)</td>
                </tr>

                <tr>
                    <td colspan="2"><strong>2. PRODUCT & SALE SPECIFICATIONS</strong></td>
                </tr>
                <tr>
                    <td><strong>Item Description:</strong></td>
                    <td><?= htmlspecialchars($cName, ENT_QUOTES, 'UTF-8'); ?> (<?= htmlspecialchars($grade, ENT_QUOTES, 'UTF-8'); ?>)</td>
                </tr>
                <tr>
                    <td><strong>Volume:</strong></td>
                    <td><?= number_format($qty, 2); ?> Kilograms</td>
                </tr>
                <tr>
                    <td><strong>Agreed Price:</strong></td>
                    <td>PHP <?= number_format($rate, 2); ?> / kg</td>
                </tr>
                <tr>
                    <td><strong>Total Gross Amount:</strong></td>
                    <td><strong>PHP <?= number_format($totalVal, 2); ?></strong></td>
                </tr>
                <tr>
                    <td><strong>Delivery Date:</strong></td>
                    <td><?= htmlspecialchars((string)$selectedDeal->delivery_date, ENT_QUOTES, 'UTF-8'); ?></td>
                </tr>
                <tr>
                    <td><strong>Inspection Result:</strong></td>
                    <td><?= $inspection ? (htmlspecialchars($inspection->inspection_status, ENT_QUOTES, 'UTF-8') . ' (Accepted: ' . ($inspection->accepted ? 'YES' : 'NO') . ')') : 'Completed Verification'; ?></td>
                </tr>

                <tr>
                    <td colspan="2"><strong>3. PAYMENT BREAKDOWN</strong></td>
                </tr>
                <?php if ($selectedDeal->payments->isEmpty()): ?>
                    <tr>
                        <td colspan="2"><em>No payment records found.</em></td>
                    </tr>
                <?php else: ?>
                    <?php foreach ($selectedDeal->payments as $idx => $p): ?>
                        <tr>
                            <td><?= htmlspecialchars($p->payment_type ?? 'Payment', ENT_QUOTES, 'UTF-8'); ?> (<?= htmlspecialchars((string)$p->paid_at, ENT_QUOTES, 'UTF-8'); ?>):</td>
                            <td>PHP <?= number_format((float)$p->amount, 2); ?> via <?= htmlspecialchars($p->paid_in ?? 'PHP', ENT_QUOTES, 'UTF-8'); ?></td>
                        </tr>
                    <?php endforeach; ?>
                <?php endif; ?>
                <tr>
                    <td><strong>Total Amount Paid:</strong></td>
                    <td><strong>PHP <?= number_format($totalPaid, 2); ?></strong></td>
                </tr>
                <tr>
                    <td><strong>Remaining Balance:</strong></td>
                    <td>PHP <?= number_format(max(0, $totalVal - $totalPaid), 2); ?></td>
                </tr>
            </table>

            <br>
            <p>
                <button type="button" onclick="window.print();">Print Official Receipt</button> | 
                <a href="deal.php?id=<?= $selectedDeal->id; ?>">View Full Contract Workspace</a>
            </p>
        </fieldset>

        <hr>
    <?php endif; ?>

    <h2>Completed Deals & Transaction History</h2>
    <p>Historical record of finalized sales, verified shipments, and fulfilled bids:</p>

    <?php if ($deals->isEmpty()): ?>
        <p>No transaction history found.</p>
    <?php else: ?>
        <table border="1" cellpadding="6" cellspacing="0">
            <thead>
                <tr>
                    <th>Deal ID</th>
                    <th>Crop</th>
                    <th>Seller</th>
                    <th>Buyer</th>
                    <th>Volume (kg)</th>
                    <th>Rate / kg</th>
                    <th>Total Value</th>
                    <th>Total Paid</th>
                    <th>Status</th>
                    <th>Receipt Action</th>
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
                    ?>
                    <tr>
                        <td>#<?= $d->id; ?></td>
                        <td><?= htmlspecialchars($cName, ENT_QUOTES, 'UTF-8'); ?></td>
                        <td><?= htmlspecialchars($sName, ENT_QUOTES, 'UTF-8'); ?></td>
                        <td><?= htmlspecialchars($bName, ENT_QUOTES, 'UTF-8'); ?></td>
                        <td><?= number_format($qty, 2); ?></td>
                        <td>PHP <?= number_format($rate, 2); ?></td>
                        <td>PHP <?= number_format($tot, 2); ?></td>
                        <td>PHP <?= number_format($paid, 2); ?></td>
                        <td><?= strtoupper(htmlspecialchars($d->status ?? 'ACTIVE', ENT_QUOTES, 'UTF-8')); ?></td>
                        <td>
                            <a href="receipt.php?deal_id=<?= $d->id; ?>">Generate Receipt</a> | 
                            <a href="deal.php?id=<?= $d->id; ?>">Contract</a>
                        </td>
                    </tr>
                <?php endforeach; ?>
            </tbody>
        </table>
    <?php endif; ?>

    <hr>
    <p><small>&copy; <?= date('Y'); ?> CropDirect Transaction Ledgers</small></p>
</body>
</html>
