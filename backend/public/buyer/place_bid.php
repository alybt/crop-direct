<?php
require_once __DIR__ . '/../init.php';

use App\Models\Listing;
use App\Models\Offer;

$user = require_role(['buyer'], '../');
$listingId = isset($_GET['listing_id']) ? (int)$_GET['listing_id'] : (isset($_POST['listing_id']) ? (int)$_POST['listing_id'] : 0);

// Handle Bid Submission
if (($_SERVER['REQUEST_METHOD'] ?? 'GET') === 'POST' && isset($_POST['action']) && $_POST['action'] === 'submit_bid') {
    $offeredPrice = (float)($_POST['offered_price_per_kg'] ?? 0);
    $validityDays = (int)($_POST['validity_days'] ?? 5);
    $validUntil = date('Y-m-d H:i:s', strtotime("+{$validityDays} days"));

    $listing = Listing::with(['stock.cycle.crop'])->find($listingId);

    if (!$listing) {
        set_flash('error', "Invalid listing selected.");
    } elseif ($offeredPrice <= 0) {
        set_flash('error', "Please enter a valid offered price per kg.");
    } else {
        $offer = Offer::create([
            'buyer_id' => $user->id,
            'listing_id' => $listingId,
            'offered_price_per_kg' => $offeredPrice,
            'valid_until' => $validUntil,
            'role' => 'buyer',
            'status' => 'pending',
            'verification' => ($user->verification === 'verified' || $user->verification === 'approved') ? 'verified' : 'pending',
        ]);

        $cName = $listing->stock->cycle->crop->crop_name ?? 'Crop';
        set_flash('success', "Your private bid #{$offer->id} of PHP " . number_format($offeredPrice, 2) . "/kg for {$cName} has been submitted to the seller for review!");
        header("Location: my_bids.php");
        exit;
    }
}

$selectedListing = $listingId > 0 ? Listing::with(['stock.cycle.crop', 'stock.cycle.farmer'])->find($listingId) : null;
$availableListings = Listing::with(['stock.cycle.crop', 'stock.cycle.farmer'])
    ->where(function ($q) {
        $q->where('status', 'available')->orWhere('status', 'active');
    })
    ->get();
?>
<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <title>CropDirect - Place Private Bid</title>
</head>
<body>
    <h1>Place Private Bid</h1>
    <?php render_nav('../'); ?>

    <?php if ($selectedListing): ?>
        <?php
            $cropName = $selectedListing->stock->cycle->crop->crop_name ?? 'Agricultural Crop';
            $farmer = $selectedListing->stock->cycle->farmer;
            $qtyKg = (float)$selectedListing->quantity_kg;
            $askingPrice = (float)$selectedListing->asking_price_per_kg;
        ?>
        <h2>Submit Private Bid for Listing #<?= $selectedListing->id; ?> (<?= htmlspecialchars($cropName, ENT_QUOTES, 'UTF-8'); ?>)</h2>
        <table border="1" cellpadding="6" cellspacing="0">
            <tr>
                <td><strong>Crop:</strong></td>
                <td><?= htmlspecialchars($cropName, ENT_QUOTES, 'UTF-8'); ?></td>
            </tr>
            <tr>
                <td><strong>Quality Grade:</strong></td>
                <td><?= htmlspecialchars($selectedListing->stock->quality_grade ?? 'Standard', ENT_QUOTES, 'UTF-8'); ?></td>
            </tr>
            <tr>
                <td><strong>Offered Quantity Available:</strong></td>
                <td><?= number_format($qtyKg, 2); ?> kg</td>
            </tr>
            <tr>
                <td><strong>Seller's Asking Price:</strong></td>
                <td>PHP <?= number_format($askingPrice, 2); ?> / kg</td>
            </tr>
            <tr>
                <td><strong>Producer / Seller:</strong></td>
                <td><?= htmlspecialchars($farmer->full_name ?? 'Producer', ENT_QUOTES, 'UTF-8'); ?></td>
            </tr>
        </table>

        <br>
        <form method="POST" action="place_bid.php">
            <input type="hidden" name="action" value="submit_bid">
            <input type="hidden" name="listing_id" value="<?= $selectedListing->id; ?>">

            <fieldset>
                <legend><strong>Private Bid Offer Form</strong></legend>

                <p>
                    <label for="offered_price_per_kg"><strong>Your Private Bid Offer Price (PHP per kg):*</strong></label><br>
                    <input type="number" id="offered_price_per_kg" name="offered_price_per_kg" step="0.01" min="1" value="<?= $askingPrice; ?>" required autofocus>
                    <br>
                    <small>Seller is asking for PHP <?= number_format($askingPrice, 2); ?>/kg. Enter your competitive proposal.</small>
                </p>

                <p>
                    <label for="validity_days">Offer Validity Period:</label><br>
                    <select id="validity_days" name="validity_days">
                        <option value="3">Valid for 3 Days</option>
                        <option value="5" selected>Valid for 5 Days</option>
                        <option value="7">Valid for 7 Days</option>
                        <option value="14">Valid for 14 Days</option>
                    </select>
                </p>

                <p>
                    <button type="submit">Submit Private Bid to Seller</button>
                </p>
            </fieldset>
        </form>
    <?php else: ?>
        <h2>Choose a Listing to Bid On</h2>
        <form method="GET" action="place_bid.php">
            <p>
                <label for="listing_id">Select Live Listing:</label><br>
                <select id="listing_id" name="listing_id" required>
                    <option value="">-- Choose a Listing --</option>
                    <?php foreach ($availableListings as $l): ?>
                        <?php
                            $c = $l->stock->cycle->crop->crop_name ?? 'Crop';
                            $f = $l->stock->cycle->farmer->full_name ?? 'Farmer';
                        ?>
                        <option value="<?= $l->id; ?>">
                            #<?= $l->id; ?>: <?= htmlspecialchars($c, ENT_QUOTES, 'UTF-8'); ?> (<?= number_format((float)$l->quantity_kg, 2); ?> kg @ PHP <?= number_format((float)$l->asking_price_per_kg, 2); ?>/kg by <?= htmlspecialchars($f, ENT_QUOTES, 'UTF-8'); ?>)
                        </option>
                    <?php endforeach; ?>
                </select>
            </p>
            <p>
                <button type="submit">Continue to Bid Form</button>
            </p>
        </form>
    <?php endif; ?>

    <hr>
    <p>
        <a href="marketplace.php">&larr; Return to Marketplace</a> | 
        <a href="my_bids.php">View My Existing Bids</a>
    </p>

    <hr>
    <p><small>&copy; <?= date('Y'); ?> CropDirect Private Bidding Engine</small></p>
</body>
</html>
