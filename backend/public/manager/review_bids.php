<?php
require_once __DIR__ . '/../init.php';

use App\Models\Offer;
use App\Models\Listing;
use App\Models\Deal;

$user = require_role(['manager'], '../');
$listingIdFilter = isset($_GET['listing_id']) ? (int)$_GET['listing_id'] : 0;

// Handle Bid Decision (Accept / Reject)
if (($_SERVER['REQUEST_METHOD'] ?? 'GET') === 'POST' && isset($_POST['action'])) {
    $offerId = (int)($_POST['offer_id'] ?? 0);
    $offer = Offer::where('id', $offerId)->whereHas('listing.stock.cycle', function ($q) use ($user) {
        $q->where('farmer_id', $user->id);
    })->with(['listing.stock.cycle.crop'])->first();

    if (!$offer) {
        set_flash('error', "Invalid offer or unauthorized action.");
    } else {
        if ($_POST['action'] === 'accept_bid') {
            $offer->status = 'accepted';
            $offer->save();

            // Create Deal record if not already created
            $deal = Deal::firstOrCreate(
                ['offer_id' => $offer->id],
                [
                    'agreed_price_per_kg' => $offer->offered_price_per_kg,
                    'agree_price_per_kg' => $offer->offered_price_per_kg,
                    'delivery_date' => date('Y-m-d', strtotime('+5 days')),
                    'status' => 'confirmed',
                ]
            );

            $cName = $offer->listing->stock->cycle->crop->crop_name ?? 'Crop';
            set_flash('success', "Offer #{$offer->id} for {$cName} accepted! Contract Deal #{$deal->id} has been created.");
            header("Location: ../deal.php?id={$deal->id}");
            exit;
        } elseif ($_POST['action'] === 'reject_bid') {
            $offer->status = 'rejected';
            $offer->save();
            set_flash('success', "Offer #{$offer->id} was rejected.");
        }
    }
    header("Location: review_bids.php" . ($listingIdFilter ? "?listing_id={$listingIdFilter}" : ''));
    exit;
}

$listings = Listing::whereHas('stock.cycle', function ($q) use ($user) {
        $q->where('farmer_id', $user->id);
    })->with('stock.cycle.crop')->get();

$offersQuery = Offer::whereHas('listing.stock.cycle', function ($q) use ($user) {
        $q->where('farmer_id', $user->id);
    })
    ->with([
        'buyer',
        'listing.stock.cycle.crop',
        'deals'
    ])
    ->orderBy('id', 'desc');

if ($listingIdFilter > 0) {
    $offersQuery->where('listing_id', $listingIdFilter);
}

$offers = $offersQuery->get();
?>
<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <title>CropDirect - Review Private Bids & True Net Profit Comparison</title>
</head>
<body>
    <h1>Review Private Bids & True Net Profit Comparison</h1>
    <?php render_nav('../'); ?>

    <h2>Incoming Private Purchase Proposals</h2>
    <p>Analyze buyer proposals side-by-side with your calculated cost of production (Puhunan) per kilogram to evaluate true net margin and commercial viability before accepting.</p>

    <form method="GET" action="review_bids.php">
        <p>
            <label for="filter_listing">Filter by Listing:</label>
            <select id="filter_listing" name="listing_id" onchange="this.form.submit();">
                <option value="0">-- All Listings --</option>
                <?php foreach ($listings as $l): ?>
                    <option value="<?= $l->id; ?>" <?= $listingIdFilter === $l->id ? 'selected' : ''; ?>>
                        Listing #<?= $l->id; ?>: <?= htmlspecialchars($l->stock->cycle->crop->crop_name ?? 'Crop', ENT_QUOTES, 'UTF-8'); ?> (<?= number_format((float)$l->quantity_kg, 2); ?> kg @ PHP <?= number_format((float)$l->asking_price_per_kg, 2); ?>/kg)
                    </option>
                <?php endforeach; ?>
            </select>
            <button type="submit">Filter</button>
        </p>
    </form>

    <hr>
    <?php if ($offers->isEmpty()): ?>
        <p>No private bids received yet for this selection.</p>
    <?php else: ?>
        <table border="1" cellpadding="6" cellspacing="0">
            <thead>
                <tr>
                    <th>Offer ID</th>
                    <th>Buyer</th>
                    <th>Crop Lot</th>
                    <th>Lot Qty (kg)</th>
                    <th>Puhunan / kg (Cost)</th>
                    <th>Asking Rate / kg</th>
                    <th>Buyer Bid / kg</th>
                    <th>True Net Margin / kg</th>
                    <th>Total True Net Profit</th>
                    <th>Projected ROI</th>
                    <th>Status</th>
                    <th>Decision Actions</th>
                </tr>
            </thead>
            <tbody>
                <?php foreach ($offers as $offer): ?>
                    <?php
                        $listing = $offer->listing;
                        $stock = $listing->stock;
                        $cycle = $stock->cycle;
                        $cropName = $cycle->crop->crop_name ?? 'Crop';
                        $buyerName = $offer->buyer->full_name ?? 'Bidder';
                        $qty = (float)$listing->quantity_kg;
                        $asking = (float)$listing->asking_price_per_kg;
                        $offered = (float)$offer->offered_price_per_kg;

                        // Calculate unit cost / puhunan per kg
                        $totalHarvested = (float)$stock->quantity_harvested_kg;
                        $totalPuhunan = (float)$cycle->total_puhunan;
                        $unitCost = ($totalHarvested > 0) ? ($totalPuhunan / $totalHarvested) : ($totalPuhunan / max(1, $qty));

                        $netMarginPerKg = $offered - $unitCost;
                        $totalNetProfit = $netMarginPerKg * $qty;
                        $roiPercentage = ($unitCost > 0) ? round(($netMarginPerKg / $unitCost) * 100, 1) : 0;
                        $deal = $offer->deals->first();
                        $status = strtolower($offer->status ?? 'pending');
                    ?>
                    <tr>
                        <td>#<?= $offer->id; ?></td>
                        <td><?= htmlspecialchars($buyerName, ENT_QUOTES, 'UTF-8'); ?></td>
                        <td><?= htmlspecialchars($cropName, ENT_QUOTES, 'UTF-8'); ?> (Lot #<?= $stock->id; ?>)</td>
                        <td><?= number_format($qty, 2); ?> kg</td>
                        <td>PHP <?= number_format($unitCost, 2); ?></td>
                        <td>PHP <?= number_format($asking, 2); ?></td>
                        <td><strong>PHP <?= number_format($offered, 2); ?></strong></td>
                        <td>
                            <?php if ($netMarginPerKg >= 0): ?>
                                <strong>+PHP <?= number_format($netMarginPerKg, 2); ?>/kg</strong>
                            <?php else: ?>
                                <em>-PHP <?= number_format(abs($netMarginPerKg), 2); ?>/kg (LOSS)</em>
                            <?php endif; ?>
                        </td>
                        <td>
                            <strong>PHP <?= number_format($totalNetProfit, 2); ?></strong>
                        </td>
                        <td><?= $roiPercentage >= 0 ? "+{$roiPercentage}%" : "{$roiPercentage}%"; ?></td>
                        <td><strong><?= strtoupper(htmlspecialchars($status, ENT_QUOTES, 'UTF-8')); ?></strong></td>
                        <td>
                            <?php if ($status === 'pending'): ?>
                                <form method="POST" action="review_bids.php">
                                    <input type="hidden" name="action" value="accept_bid">
                                    <input type="hidden" name="offer_id" value="<?= $offer->id; ?>">
                                    <button type="submit" onclick="return confirm('Accept this bid of PHP <?= number_format($offered, 2); ?>/kg? This will create a binding trade contract.');">Accept Bid</button>
                                </form>
                                &nbsp;
                                <form method="POST" action="review_bids.php">
                                    <input type="hidden" name="action" value="reject_bid">
                                    <input type="hidden" name="offer_id" value="<?= $offer->id; ?>">
                                    <button type="submit" onclick="return confirm('Decline this bid proposal?');">Reject Bid</button>
                                </form>
                            <?php elseif ($status === 'accepted'): ?>
                                <em>Bid Accepted</em>
                                <?php if ($deal): ?>
                                    | <a href="../deal.php?id=<?= $deal->id; ?>">View Contract Deal #<?= $deal->id; ?></a>
                                <?php endif; ?>
                            <?php else: ?>
                                <em>Rejected</em>
                            <?php endif; ?>
                        </td>
                    </tr>
                <?php endforeach; ?>
            </tbody>
        </table>
    <?php endif; ?>

    <hr>
    <p>
        <a href="inventory.php">Next: Check Stockpile Inventory &rarr;</a> | 
        <a href="my_listings.php">My Listings</a> | 
        <a href="index.php">Return to Seller Dashboard</a>
    </p>

    <hr>
    <p><small>&copy; <?= date('Y'); ?> CropDirect Commercial Intelligence</small></p>
</body>
</html>
