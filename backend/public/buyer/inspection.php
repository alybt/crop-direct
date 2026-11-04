<?php
require_once __DIR__ . '/../init.php';

use App\Models\Deal;
use App\Models\DealInspection;
use App\Models\Adjustment;

$user = require_role(['buyer'], '../');
$dealId = isset($_GET['deal_id']) ? (int)$_GET['deal_id'] : (isset($_POST['deal_id']) ? (int)$_POST['deal_id'] : 0);

// Handle Inspection Submission
if (($_SERVER['REQUEST_METHOD'] ?? 'GET') === 'POST' && isset($_POST['action']) && $_POST['action'] === 'submit_inspection') {
    $deal = Deal::with(['offer.listing.stock'])->find($dealId);

    if (!$deal || $deal->offer->buyer_id !== $user->id) {
        set_flash('error', "Unauthorized or invalid deal selected.");
    } else {
        $arrivalDate = $_POST['arrival_date'] ?: date('Y-m-d');
        $inspectionStatus = trim($_POST['inspection_status'] ?? 'Passed Standards');
        $accepted = (int)($_POST['accepted'] ?? 1) === 1;
        $priceDecision = trim($_POST['price_decision'] ?? 'keep');
        $revisedPrice = (float)($_POST['revised_price'] ?? 0);
        $reason = trim($_POST['reason'] ?? '');

        // 1. Create Deal Inspection record
        DealInspection::create([
            'deal_id' => $deal->id,
            'arrival_date' => $arrivalDate,
            'inspection_status' => $inspectionStatus,
            'accepted' => $accepted,
            'status' => $accepted ? 'approved' : 'rejected',
        ]);

        // 2. Handle Price Adjustment if renegotiating
        if ($priceDecision === 'renegotiate' && $revisedPrice > 0) {
            $originalPrice = (float)($deal->agree_price_per_kg ?: $deal->agreed_price_per_kg);
            Adjustment::create([
                'deal_id' => $deal->id,
                'original_price' => $originalPrice,
                'revised_price' => $revisedPrice,
                'reason' => !empty($reason) ? $reason : "Post-arrival inspection adjustment ({$inspectionStatus})",
            ]);
            $deal->agree_price_per_kg = $revisedPrice;
            $deal->status = 'renegotiated';
            $deal->save();
            set_flash('success', "Goods arrival confirmed! Inspection recorded and renegotiated price of PHP " . number_format($revisedPrice, 2) . "/kg submitted.");
        } else {
            $deal->status = $accepted ? 'inspected_accepted' : 'inspection_rejected';
            $deal->save();
            set_flash('success', "Goods arrival confirmed! Inspection status recorded as '{$inspectionStatus}'. Original agreed price retained.");
        }
        header("Location: inspection.php?deal_id={$deal->id}");
        exit;
    }
}

$selectedDeal = null;
if ($dealId > 0) {
    $selectedDeal = Deal::with([
        'offer.listing.stock.cycle.crop',
        'offer.listing.stock.cycle.farmer',
        'dealInspections',
        'adjustments',
        'payments'
    ])->whereHas('offer', function ($q) use ($user) {
        $q->where('buyer_id', $user->id);
    })->find($dealId);
}

// Fetch all deals belonging to this buyer
$buyerDeals = Deal::with([
    'offer.listing.stock.cycle.crop',
    'offer.listing.stock.cycle.farmer',
    'dealInspections'
])->whereHas('offer', function ($q) use ($user) {
    $q->where('buyer_id', $user->id);
})->orderBy('id', 'desc')->get();
?>
<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <title>CropDirect - Inspection & Final Price Confirmation</title>
</head>
<body>
    <h1>Inspection & Final Price Confirmation</h1>
    <?php render_nav('../'); ?>

    <h2>Goods Arrival & Quality Verification</h2>
    <p>Upon receiving your delivery lot, verify physical produce condition, weigh the shipment, and choose to retain the contracted rate or propose a final price renegotiation.</p>

    <?php if ($selectedDeal): ?>
        <?php
            $cropName = $selectedDeal->offer->listing->stock->cycle->crop->crop_name ?? 'Crop';
            $farmer = $selectedDeal->offer->listing->stock->cycle->farmer;
            $currentPrice = (float)($selectedDeal->agree_price_per_kg ?: $selectedDeal->agreed_price_per_kg);
            $qty = (float)($selectedDeal->offer->listing->quantity_kg ?? 0);
            $existingInspections = $selectedDeal->dealInspections;
        ?>
        <h2>Conduct Arrival Inspection: Deal #<?= $selectedDeal->id; ?> (<?= htmlspecialchars($cropName, ENT_QUOTES, 'UTF-8'); ?>)</h2>
        <table border="1" cellpadding="6" cellspacing="0">
            <tr>
                <td><strong>Produce:</strong></td>
                <td><?= htmlspecialchars($cropName, ENT_QUOTES, 'UTF-8'); ?></td>
            </tr>
            <tr>
                <td><strong>Seller:</strong></td>
                <td><?= htmlspecialchars($farmer->full_name ?? 'Producer', ENT_QUOTES, 'UTF-8'); ?></td>
            </tr>
            <tr>
                <td><strong>Total Volume:</strong></td>
                <td><?= number_format($qty, 2); ?> kg</td>
            </tr>
            <tr>
                <td><strong>Current Contract Price:</strong></td>
                <td>PHP <?= number_format($currentPrice, 2); ?> / kg</td>
            </tr>
            <tr>
                <td><strong>Scheduled Delivery:</strong></td>
                <td><?= htmlspecialchars((string)$selectedDeal->delivery_date, ENT_QUOTES, 'UTF-8'); ?></td>
            </tr>
            <tr>
                <td><strong>Deal Status:</strong></td>
                <td><?= strtoupper(htmlspecialchars($selectedDeal->status ?? 'ACTIVE', ENT_QUOTES, 'UTF-8')); ?></td>
            </tr>
        </table>

        <br>
        <form method="POST" action="inspection.php">
            <input type="hidden" name="action" value="submit_inspection">
            <input type="hidden" name="deal_id" value="<?= $selectedDeal->id; ?>">

            <fieldset>
                <legend><strong>Step 1: Arrival & Quality Inspection</strong></legend>

                <p>
                    <label for="arrival_date">Actual Arrival Date:*</label><br>
                    <input type="date" id="arrival_date" name="arrival_date" value="<?= date('Y-m-d'); ?>" required>
                </p>

                <p>
                    <label for="inspection_status">Inspection Result:*</label><br>
                    <select id="inspection_status" name="inspection_status" required>
                        <option value="Passed Standards (Grade A)">Passed Standards - Produce matches agreed grade & quality</option>
                        <option value="Minor Defects (Moisture/Size)">Minor Defects - High moisture content or slight size variance</option>
                        <option value="Transit Damage (Bruising)">Transit Damage - Physical bruising or transit spoilage</option>
                        <option value="Failed Inspection">Failed Inspection - Substandard quality</option>
                    </select>
                </p>

                <p>
                    <label><strong>Acceptance:</strong></label><br>
                    <label>
                        <input type="radio" name="accepted" value="1" checked> Accept Delivery Lot
                    </label>
                    &nbsp;&nbsp;
                    <label>
                        <input type="radio" name="accepted" value="0"> Reject Delivery Lot
                    </label>
                </p>
            </fieldset>

            <br>

            <fieldset>
                <legend><strong>Step 2: Final Price Confirmation or Renegotiation</strong></legend>

                <p>
                    <label>
                        <input type="radio" name="price_decision" value="keep" checked>
                        <strong>Keep Agreed Price:</strong> Maintain current contract rate of PHP <?= number_format($currentPrice, 2); ?>/kg.
                    </label>
                </p>

                <p>
                    <label>
                        <input type="radio" name="price_decision" value="renegotiate">
                        <strong>Renegotiate Price:</strong> Propose revised price per kg based on inspection findings.
                    </label>
                </p>

                <p>
                    <label for="revised_price">Revised Price (PHP per kg - if renegotiating):</label><br>
                    <input type="number" id="revised_price" name="revised_price" step="0.01" min="1" value="<?= $currentPrice; ?>">
                </p>

                <p>
                    <label for="reason">Reason / Deduction Justification:</label><br>
                    <textarea id="reason" name="reason" rows="2" cols="40" placeholder="e.g. 5% moisture loss discount, grade variance adjustment"></textarea>
                </p>
            </fieldset>

            <br>
            <p>
                <button type="submit">Submit Arrival Inspection & Final Price</button>
            </p>
        </form>

        <?php if ($existingInspections->isNotEmpty()): ?>
            <hr>
            <h3>Existing Inspection Records for Deal #<?= $selectedDeal->id; ?></h3>
            <table border="1" cellpadding="6" cellspacing="0">
                <thead>
                    <tr>
                        <th>Inspection ID</th>
                        <th>Arrival Date</th>
                        <th>Inspection Status</th>
                        <th>Accepted?</th>
                        <th>Overall Status</th>
                    </tr>
                </thead>
                <tbody>
                    <?php foreach ($existingInspections as $insp): ?>
                        <tr>
                            <td>#<?= $insp->id; ?></td>
                            <td><?= htmlspecialchars((string)$insp->arrival_date, ENT_QUOTES, 'UTF-8'); ?></td>
                            <td><?= htmlspecialchars($insp->inspection_status, ENT_QUOTES, 'UTF-8'); ?></td>
                            <td><?= $insp->accepted ? 'YES' : 'NO'; ?></td>
                            <td><?= strtoupper(htmlspecialchars($insp->status ?? 'RECORDED', ENT_QUOTES, 'UTF-8')); ?></td>
                        </tr>
                    <?php endforeach; ?>
                </tbody>
            </table>
        <?php endif; ?>

        <hr>
    <?php endif; ?>

    <h2>Select a Deal for Arrival Inspection</h2>
    <p>Choose any of your active purchases to log inspection findings:</p>

    <?php if ($buyerDeals->isEmpty()): ?>
        <p>You have no active trade contracts eligible for inspection.</p>
    <?php else: ?>
        <table border="1" cellpadding="6" cellspacing="0">
            <thead>
                <tr>
                    <th>Deal ID</th>
                    <th>Crop</th>
                    <th>Seller</th>
                    <th>Rate / kg</th>
                    <th>Volume (kg)</th>
                    <th>Delivery Date</th>
                    <th>Status</th>
                    <th>Action</th>
                </tr>
            </thead>
            <tbody>
                <?php foreach ($buyerDeals as $d): ?>
                    <?php
                        $c = $d->offer->listing->stock->cycle->crop->crop_name ?? 'Crop';
                        $s = $d->offer->listing->stock->cycle->farmer->full_name ?? 'Seller';
                        $r = (float)($d->agree_price_per_kg ?: $d->agreed_price_per_kg);
                        $q = (float)($d->offer->listing->quantity_kg ?? 0);
                    ?>
                    <tr>
                        <td>#<?= $d->id; ?></td>
                        <td><?= htmlspecialchars($c, ENT_QUOTES, 'UTF-8'); ?></td>
                        <td><?= htmlspecialchars($s, ENT_QUOTES, 'UTF-8'); ?></td>
                        <td>PHP <?= number_format($r, 2); ?></td>
                        <td><?= number_format($q, 2); ?></td>
                        <td><?= htmlspecialchars((string)$d->delivery_date, ENT_QUOTES, 'UTF-8'); ?></td>
                        <td><?= strtoupper(htmlspecialchars($d->status ?? 'ACTIVE', ENT_QUOTES, 'UTF-8')); ?></td>
                        <td>
                            <a href="inspection.php?deal_id=<?= $d->id; ?>"><strong>Inspect & Finalize Price</strong></a> | 
                            <a href="../deal.php?id=<?= $d->id; ?>">Contract</a>
                        </td>
                    </tr>
                <?php endforeach; ?>
            </tbody>
        </table>
    <?php endif; ?>

    <hr>
    <p><small>&copy; <?= date('Y'); ?> CropDirect Produce Quality Assurance</small></p>
</body>
</html>
