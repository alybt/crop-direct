<?php
require_once __DIR__ . '/../init.php';

use App\Models\Offer;
use App\Models\Deal;
use App\Models\Listing;

$user = require_role(['buyer'], '../');

$myOffers = Offer::where('buyer_id', $user->id)
    ->with(['listing.stock.cycle.crop', 'listing.stock.cycle.farmer', 'deals'])
    ->orderBy('id', 'desc')
    ->get();

$pendingOffersCount = $myOffers->where('status', 'pending')->count();
$acceptedOffersCount = $myOffers->where('status', 'accepted')->count();

$myDeals = Deal::whereHas('offer', function ($q) use ($user) {
        $q->where('buyer_id', $user->id);
    })
    ->with(['offer.listing.stock.cycle.crop', 'offer.listing.stock.cycle.farmer', 'payments'])
    ->orderBy('id', 'desc')
    ->get();

$activeListingsCount = Listing::where('status', 'available')->orWhere('status', 'active')->count();
?>
<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <title>CropDirect - Bidder Dashboard</title>
</head>
<body>
    <h1>Bidder / Buyer Dashboard</h1>
    <?php render_nav('../'); ?>

    <h2>Welcome, <?= htmlspecialchars($user->full_name, ENT_QUOTES, 'UTF-8'); ?>!</h2>
    <p>
        Account Verification Status: 
        <strong><?= strtoupper(htmlspecialchars($user->verification ?? 'UNVERIFIED', ENT_QUOTES, 'UTF-8')); ?></strong>
        ( <a href="verification_status.php">Check Verification Details</a> | <a href="upload_id.php">Upload ID / Documents</a> )
    </p>

    <table border="1" cellpadding="6" cellspacing="0">
        <thead>
            <tr>
                <th>Total Bids Placed</th>
                <th>Pending Bids</th>
                <th>Accepted Bids</th>
                <th>Active Deals & Contracts</th>
                <th>Live Listings in Marketplace</th>
            </tr>
        </thead>
        <tbody>
            <tr>
                <td><?= $myOffers->count(); ?></td>
                <td><?= $pendingOffersCount; ?></td>
                <td><?= $acceptedOffersCount; ?></td>
                <td><?= $myDeals->count(); ?></td>
                <td><?= $activeListingsCount; ?></td>
            </tr>
        </tbody>
    </table>

    <br>
    <h3>Quick Navigation</h3>
    <ul>
        <li><a href="marketplace.php"><strong>Browse Live Marketplace:</strong> View available harvest listings and submit private bids</a></li>
        <li><a href="my_bids.php"><strong>My Bids:</strong> Track the status of all your submitted private bids</a></li>
        <li><a href="inspection.php"><strong>Inspection & Final Price:</strong> Confirm goods upon arrival, inspect quality, or renegotiate terms</a></li>
        <li><a href="../deal.php"><strong>Contract Negotiation Workspace:</strong> Review agreed deal terms and manage active trade contracts</a></li>
        <li><a href="../payment.php"><strong>Payments:</strong> Pay down payments and finalize settlements</a></li>
        <li><a href="../receipt.php"><strong>Receipts & History:</strong> View official invoices and completed purchase records</a></li>
        <li><a href="upload_id.php"><strong>Verification Documents:</strong> Upload or re-upload verification documents</a></li>
    </ul>

    <hr>
    <h2>Your Recent Bids</h2>
    <?php if ($myOffers->isEmpty()): ?>
        <p>You have not placed any bids yet. <a href="marketplace.php">Browse the marketplace</a> to find crops and place a private bid.</p>
    <?php else: ?>
        <table border="1" cellpadding="6" cellspacing="0">
            <thead>
                <tr>
                    <th>Offer ID</th>
                    <th>Crop</th>
                    <th>Seller</th>
                    <th>Your Bid / kg</th>
                    <th>Asking Price / kg</th>
                    <th>Status</th>
                    <th>Valid Until</th>
                    <th>Action</th>
                </tr>
            </thead>
            <tbody>
                <?php foreach ($myOffers->take(5) as $offer): ?>
                    <?php
                        $cName = $offer->listing->stock->cycle->crop->crop_name ?? 'Crop';
                        $sName = $offer->listing->stock->cycle->farmer->full_name ?? 'Producer';
                        $asking = (float)($offer->listing->asking_price_per_kg ?? 0);
                        $deal = $offer->deals->first();
                    ?>
                    <tr>
                        <td>#<?= $offer->id; ?></td>
                        <td><?= htmlspecialchars($cName, ENT_QUOTES, 'UTF-8'); ?></td>
                        <td><?= htmlspecialchars($sName, ENT_QUOTES, 'UTF-8'); ?></td>
                        <td>PHP <?= number_format((float)$offer->offered_price_per_kg, 2); ?></td>
                        <td>PHP <?= number_format($asking, 2); ?></td>
                        <td><strong><?= strtoupper(htmlspecialchars($offer->status ?? 'PENDING', ENT_QUOTES, 'UTF-8')); ?></strong></td>
                        <td><?= htmlspecialchars((string)$offer->valid_until, ENT_QUOTES, 'UTF-8'); ?></td>
                        <td>
                            <?php if ($deal): ?>
                                <a href="../deal.php?id=<?= $deal->id; ?>">View Deal</a> | 
                                <a href="../payment.php?deal_id=<?= $deal->id; ?>">Pay</a>
                            <?php else: ?>
                                <a href="my_bids.php">View Details</a>
                            <?php endif; ?>
                        </td>
                    </tr>
                <?php endforeach; ?>
            </tbody>
        </table>
        <p><a href="my_bids.php">View all my bids &rarr;</a></p>
    <?php endif; ?>

    <hr>
    <h2>Active Deals & Shipments</h2>
    <?php if ($myDeals->isEmpty()): ?>
        <p>No active trade contracts found.</p>
    <?php else: ?>
        <table border="1" cellpadding="6" cellspacing="0">
            <thead>
                <tr>
                    <th>Deal ID</th>
                    <th>Crop</th>
                    <th>Seller</th>
                    <th>Agreed Rate / kg</th>
                    <th>Volume (kg)</th>
                    <th>Total Contract</th>
                    <th>Status</th>
                    <th>Actions</th>
                </tr>
            </thead>
            <tbody>
                <?php foreach ($myDeals->take(5) as $d): ?>
                    <?php
                        $cName = $d->offer->listing->stock->cycle->crop->crop_name ?? 'Crop';
                        $sName = $d->offer->listing->stock->cycle->farmer->full_name ?? 'Producer';
                        $qty = (float)($d->offer->listing->quantity_kg ?? 0);
                        $rate = (float)($d->agree_price_per_kg ?: $d->agreed_price_per_kg);
                        $tot = $qty * $rate;
                    ?>
                    <tr>
                        <td>#<?= $d->id; ?></td>
                        <td><?= htmlspecialchars($cName, ENT_QUOTES, 'UTF-8'); ?></td>
                        <td><?= htmlspecialchars($sName, ENT_QUOTES, 'UTF-8'); ?></td>
                        <td>PHP <?= number_format($rate, 2); ?></td>
                        <td><?= number_format($qty, 2); ?> kg</td>
                        <td>PHP <?= number_format($tot, 2); ?></td>
                        <td><strong><?= strtoupper(htmlspecialchars($d->status ?? 'ACTIVE', ENT_QUOTES, 'UTF-8')); ?></strong></td>
                        <td>
                            <a href="../deal.php?id=<?= $d->id; ?>">Negotiate / View</a> | 
                            <a href="../payment.php?deal_id=<?= $d->id; ?>">Pay</a> | 
                            <a href="inspection.php?deal_id=<?= $d->id; ?>">Inspect</a>
                        </td>
                    </tr>
                <?php endforeach; ?>
            </tbody>
        </table>
    <?php endif; ?>

    <hr>
    <p><small>&copy; <?= date('Y'); ?> CropDirect Bidder Gateway</small></p>
</body>
</html>
