<?php
require_once __DIR__ . '/../init.php';

use App\Models\Offer;

$user = require_role(['buyer'], '../');

$offers = Offer::where('buyer_id', $user->id)
    ->with([
        'listing.stock.cycle.crop',
        'listing.stock.cycle.farmer',
        'deals.payments'
    ])
    ->orderBy('id', 'desc')
    ->get();
?>
<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <title>CropDirect - My Bids</title>
</head>
<body>
    <h1>My Private Bids</h1>
    <?php render_nav('../'); ?>

    <h2>Overview of Submitted Offers</h2>
    <p>Track the real-time status of your agricultural purchase proposals.</p>

    <?php if ($offers->isEmpty()): ?>
        <p>You have not placed any bids yet.</p>
        <p><a href="marketplace.php">Browse Marketplace and place your first bid</a></p>
    <?php else: ?>
        <table border="1" cellpadding="6" cellspacing="0">
            <thead>
                <tr>
                    <th>Offer ID</th>
                    <th>Crop</th>
                    <th>Seller / Farmer</th>
                    <th>Seller Asking Rate</th>
                    <th>Your Offered Rate</th>
                    <th>Offered Lot Quantity</th>
                    <th>Estimated Value</th>
                    <th>Offer Status</th>
                    <th>Valid Until</th>
                    <th>Actions & Next Steps</th>
                </tr>
            </thead>
            <tbody>
                <?php foreach ($offers as $offer): ?>
                    <?php
                        $cropName = $offer->listing->stock->cycle->crop->crop_name ?? 'Crop';
                        $farmer = $offer->listing->stock->cycle->farmer->full_name ?? 'Farmer';
                        $asking = (float)($offer->listing->asking_price_per_kg ?? 0);
                        $offered = (float)$offer->offered_price_per_kg;
                        $qty = (float)($offer->listing->quantity_kg ?? 0);
                        $estTotal = $qty * $offered;
                        $deal = $offer->deals->first();
                        $status = strtolower($offer->status ?? 'pending');
                    ?>
                    <tr>
                        <td>#<?= $offer->id; ?></td>
                        <td><?= htmlspecialchars($cropName, ENT_QUOTES, 'UTF-8'); ?></td>
                        <td><?= htmlspecialchars($farmer, ENT_QUOTES, 'UTF-8'); ?></td>
                        <td>PHP <?= number_format($asking, 2); ?> / kg</td>
                        <td><strong>PHP <?= number_format($offered, 2); ?> / kg</strong></td>
                        <td><?= number_format($qty, 2); ?> kg</td>
                        <td>PHP <?= number_format($estTotal, 2); ?></td>
                        <td>
                            <?php if ($status === 'accepted'): ?>
                                <strong>ACCEPTED</strong>
                            <?php elseif ($status === 'rejected'): ?>
                                <strong>REJECTED</strong>
                            <?php else: ?>
                                <em>SENT / PENDING REVIEW</em>
                            <?php endif; ?>
                        </td>
                        <td><?= htmlspecialchars((string)$offer->valid_until, ENT_QUOTES, 'UTF-8'); ?></td>
                        <td>
                            <?php if ($status === 'accepted' && $deal): ?>
                                <a href="../deal.php?id=<?= $deal->id; ?>"><strong>View Contract & Negotiation</strong></a> | 
                                <a href="../payment.php?deal_id=<?= $deal->id; ?>"><strong>Make Payment</strong></a> | 
                                <a href="inspection.php?deal_id=<?= $deal->id; ?>">Inspect Arrival</a>
                            <?php elseif ($status === 'rejected'): ?>
                                <em>Offer declined by seller</em>
                            <?php else: ?>
                                <em>Waiting for seller decision</em>
                            <?php endif; ?>
                        </td>
                    </tr>
                <?php endforeach; ?>
            </tbody>
        </table>
    <?php endif; ?>

    <hr>
    <p>
        <a href="marketplace.php">Browse Marketplace for more crops</a> | 
        <a href="index.php">Return to Bidder Dashboard</a>
    </p>

    <hr>
    <p><small>&copy; <?= date('Y'); ?> CropDirect Private Bids Center</small></p>
</body>
</html>
