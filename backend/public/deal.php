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
?>
<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <title>CropDirect - Deal & Negotiation Page</title>
</head>
<body>
    <h1>Deal & Negotiation Workspace</h1>
    <?php render_nav(''); ?>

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
        ?>
        <h2>Contract & Negotiation Details: Deal #<?= $activeDeal->id; ?></h2>
        <p>
            Status: <strong><?= strtoupper(htmlspecialchars($activeDeal->status ?? 'ACTIVE', ENT_QUOTES, 'UTF-8')); ?></strong>
        </p>

        <table border="1" cellpadding="6" cellspacing="0">
            <thead>
                <tr>
                    <th colspan="2">Agreed Terms & Conditions</th>
                </tr>
            </thead>
            <tbody>
                <tr>
                    <td><strong>Commodity / Crop:</strong></td>
                    <td><?= htmlspecialchars($cropName, ENT_QUOTES, 'UTF-8'); ?> (Grade: <?= htmlspecialchars($activeDeal->offer->listing->stock->quality_grade ?? 'Standard', ENT_QUOTES, 'UTF-8'); ?>)</td>
                </tr>
                <tr>
                    <td><strong>Seller / Operator:</strong></td>
                    <td><?= htmlspecialchars($farmer->full_name ?? 'N/A', ENT_QUOTES, 'UTF-8'); ?> (<?= htmlspecialchars($farmer->email ?? '', ENT_QUOTES, 'UTF-8'); ?>)</td>
                </tr>
                <tr>
                    <td><strong>Bidder / Buyer:</strong></td>
                    <td><?= htmlspecialchars($buyer->full_name ?? 'N/A', ENT_QUOTES, 'UTF-8'); ?> (<?= htmlspecialchars($buyer->email ?? '', ENT_QUOTES, 'UTF-8'); ?>)</td>
                </tr>
                <tr>
                    <td><strong>Volume / Quantity:</strong></td>
                    <td><?= number_format($quantityKg, 2); ?> kg</td>
                </tr>
                <tr>
                    <td><strong>Agreed Price per kg:</strong></td>
                    <td>PHP <?= number_format($currentPricePerKg, 2); ?> / kg
                        <?php if ($latestAdjustment): ?>
                            (Original: PHP <?= number_format((float)$latestAdjustment->original_price, 2); ?>)
                        <?php endif; ?>
                    </td>
                </tr>
                <tr>
                    <td><strong>Total Transaction Value:</strong></td>
                    <td><strong>PHP <?= number_format($totalContractValue, 2); ?></strong></td>
                </tr>
                <tr>
                    <td><strong>Scheduled Delivery Date:</strong></td>
                    <td><?= htmlspecialchars((string)$activeDeal->delivery_date, ENT_QUOTES, 'UTF-8'); ?></td>
                </tr>
                <tr>
                    <td><strong>Transportation Service:</strong></td>
                    <td><?= ($activeDeal->offer->listing->is_transportation_avail ?? false) ? 'Included / Handled by Producer' : 'Buyer Pickup / Handled by Buyer'; ?></td>
                </tr>
                <tr>
                    <td><strong>Payment Status:</strong></td>
                    <td>
                        Paid: PHP <?= number_format($totalPaid, 2); ?> | Balance: PHP <?= number_format($balanceDue, 2); ?>
                        (<?= $totalPaid >= $totalContractValue ? 'PAID IN FULL' : ($totalPaid > 0 ? 'PARTIALLY PAID' : 'PENDING PAYMENT'); ?>)
                    </td>
                </tr>
            </tbody>
        </table>

        <h3>Deal Actions & Operations</h3>
        <p>
            <a href="payment.php?deal_id=<?= $activeDeal->id; ?>"><strong>Proceed to Payment (Down Payment / Final Payment)</strong></a> | 
            <a href="receipt.php?deal_id=<?= $activeDeal->id; ?>"><strong>View Receipt & Invoices</strong></a> | 
            <?php if ($user->id === ($buyer->id ?? null) || $user->role === 'admin'): ?>
                <a href="buyer/inspection.php?deal_id=<?= $activeDeal->id; ?>"><strong>Inspect Goods on Arrival & Final Price</strong></a> | 
            <?php endif; ?>
            <a href="deal.php">Back to All Deals</a>
        </p>

        <?php if ($activeDeal->status !== 'cancelled' && $activeDeal->status !== 'completed'): ?>
            <hr>
            <h3>Cancel Deal</h3>
            <p>Either party may cancel this contract if terms or conditions cannot be fulfilled:</p>
            <form method="POST" action="deal.php">
                <input type="hidden" name="action" value="cancel_deal">
                <input type="hidden" name="deal_id" value="<?= $activeDeal->id; ?>">
                <button type="submit" onclick="return confirm('Are you sure you want to cancel Deal #<?= $activeDeal->id; ?>?');">Cancel Deal</button>
            </form>

            <hr>
            <h3>Price / Terms Renegotiation</h3>
            <p>Both buyer and seller can propose revised pricing adjustments based on logistics or inspection:</p>
            <form method="POST" action="deal.php">
                <input type="hidden" name="action" value="add_adjustment">
                <input type="hidden" name="deal_id" value="<?= $activeDeal->id; ?>">
                <p>
                    <label for="revised_price">Revised Price (PHP per kg):</label><br>
                    <input type="number" id="revised_price" name="revised_price" step="0.01" min="1" value="<?= $currentPricePerKg; ?>" required>
                </p>
                <p>
                    <label for="reason">Reason for Price Adjustment:</label><br>
                    <textarea id="reason" name="reason" rows="2" cols="40" placeholder="e.g. Moisture deduction, arrival volume adjustment, freight compensation" required></textarea>
                </p>
                <p>
                    <button type="submit">Submit Renegotiated Terms</button>
                </p>
            </form>
        <?php endif; ?>

        <?php if ($activeDeal->adjustments->isNotEmpty()): ?>
            <hr>
            <h3>Adjustment History</h3>
            <table border="1" cellpadding="6" cellspacing="0">
                <thead>
                    <tr>
                        <th>ID</th>
                        <th>Original Price</th>
                        <th>Revised Price</th>
                        <th>Reason</th>
                    </tr>
                </thead>
                <tbody>
                    <?php foreach ($activeDeal->adjustments as $adj): ?>
                        <tr>
                            <td>#<?= $adj->id; ?></td>
                            <td>PHP <?= number_format((float)$adj->original_price, 2); ?></td>
                            <td>PHP <?= number_format((float)$adj->revised_price, 2); ?></td>
                            <td><?= htmlspecialchars($adj->reason ?? 'N/A', ENT_QUOTES, 'UTF-8'); ?></td>
                        </tr>
                    <?php endforeach; ?>
                </tbody>
            </table>
        <?php endif; ?>

        <hr>
    <?php endif; ?>

    <h2>Your Active Deals & Contracts</h2>
    <?php if ($userDeals->isEmpty()): ?>
        <p>No transactions found at this time.</p>
    <?php else: ?>
        <table border="1" cellpadding="6" cellspacing="0">
            <thead>
                <tr>
                    <th>Deal ID</th>
                    <th>Crop</th>
                    <th>Seller</th>
                    <th>Buyer</th>
                    <th>Agreed Price / kg</th>
                    <th>Quantity (kg)</th>
                    <th>Total Value</th>
                    <th>Delivery Date</th>
                    <th>Status</th>
                    <th>Actions</th>
                </tr>
            </thead>
            <tbody>
                <?php foreach ($userDeals as $d): ?>
                    <?php
                        $cName = $d->offer->listing->stock->cycle->crop->crop_name ?? 'Crop';
                        $sName = $d->offer->listing->stock->cycle->farmer->full_name ?? 'Farmer';
                        $bName = $d->offer->buyer->full_name ?? 'Buyer';
                        $qty = (float)($d->offer->listing->quantity_kg ?? 0);
                        $rate = (float)($d->agree_price_per_kg ?: $d->agreed_price_per_kg);
                        $val = $qty * $rate;
                    ?>
                    <tr>
                        <td>#<?= $d->id; ?></td>
                        <td><?= htmlspecialchars($cName, ENT_QUOTES, 'UTF-8'); ?></td>
                        <td><?= htmlspecialchars($sName, ENT_QUOTES, 'UTF-8'); ?></td>
                        <td><?= htmlspecialchars($bName, ENT_QUOTES, 'UTF-8'); ?></td>
                        <td>PHP <?= number_format($rate, 2); ?></td>
                        <td><?= number_format($qty, 2); ?></td>
                        <td>PHP <?= number_format($val, 2); ?></td>
                        <td><?= htmlspecialchars((string)$d->delivery_date, ENT_QUOTES, 'UTF-8'); ?></td>
                        <td><strong><?= htmlspecialchars(strtoupper($d->status ?? 'ACTIVE'), ENT_QUOTES, 'UTF-8'); ?></strong></td>
                        <td>
                            <a href="deal.php?id=<?= $d->id; ?>">View & Negotiate</a> | 
                            <a href="payment.php?deal_id=<?= $d->id; ?>">Payment</a> | 
                            <a href="receipt.php?deal_id=<?= $d->id; ?>">Receipt</a>
                        </td>
                    </tr>
                <?php endforeach; ?>
            </tbody>
        </table>
    <?php endif; ?>

    <hr>
    <p><small>&copy; <?= date('Y'); ?> CropDirect Negotiation Portal</small></p>
</body>
</html>
