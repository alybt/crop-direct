<?php
require_once __DIR__ . '/../init.php';

use App\Models\Offer;

$user = require_role(['buyer'], '../');

$offers = Offer::where('buyer_id', $user->id)
    ->with([
        'listing.stock.cycle.crop',
        'listing.stock.cycle.farmer',
        'listing.components.stock',
        'deals.payments'
    ])
    ->orderBy('id', 'desc')
    ->get();

$statusFilter = $_GET['status'] ?? 'all';
$availableFilters = ['all', 'pending', 'awarded', 'lost', 'rejected', 'expired'];
if (!in_array($statusFilter, $availableFilters, true)) {
    $statusFilter = 'all';
}

$offerStatus = static function (Offer $offer): string {
    return strtolower((string)($offer->status ?? 'pending'));
};
$offerGroups = [
    'all' => $offers,
    'pending' => $offers->filter(fn($offer) => $offerStatus($offer) === 'pending'),
    'awarded' => $offers->filter(fn($offer) => $offerStatus($offer) === 'accepted'),
    'lost' => $offers->filter(fn($offer) => $offerStatus($offer) === 'lost'),
    'rejected' => $offers->filter(fn($offer) => $offerStatus($offer) === 'rejected'),
    'expired' => $offers->filter(fn($offer) => $offerStatus($offer) === 'expired'),
];
$visibleOffers = $offerGroups[$statusFilter];

$tabs = [
    'all' => 'All',
    'pending' => 'Pending',
    'awarded' => 'Awarded',
    'lost' => 'Lost the Bid',
    'rejected' => 'Rejected',
];
if ($offerGroups['expired']->isNotEmpty()) {
    $tabs['expired'] = 'Expired';
}

$gradeLabel = static function ($value): string {
    $grade = strtolower(trim((string)$value));
    if ($grade === 'good' || $grade === 'class a') {
        return 'Good · Grade 1';
    }
    if ($grade === 'lo' || $grade === 'class b') {
        return 'LO · Grade 2';
    }
    if ($grade === 'disregard' || $grade === 'class c') {
        return 'Disregard · Grade 3';
    }
    return trim((string)$value) !== '' ? trim((string)$value) : 'Ungraded';
};
?>
<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>CropDirect - My Offers</title>
    <style>
        .offers-page {
            --offers-ink: #172b3b;
            --offers-muted: #8290a6;
            --offers-line: #e7e9ed;
            --offers-green: #009b70;
            --offers-green-bg: #effbf6;
            color: var(--offers-ink);
            min-width: 0;
        }
        .offers-page *,
        .offers-page *::before,
        .offers-page *::after { box-sizing: border-box; }
        .offers-header { margin-bottom: 24px; }
        .offers-header h1 {
            margin: 0 0 8px;
            color: #0b3c49;
            font-size: clamp(1.7rem, 3vw, 2.2rem);
        }
        .offers-header p { color: #64748b; margin: 0; }
        .offers-tabs {
            display: inline-flex;
            flex-wrap: wrap;
            gap: 4px;
            padding: 5px;
            margin-bottom: 20px;
            border: 1px solid var(--offers-line);
            border-radius: 16px;
            background: #f5f6f7;
        }
        .offers-tab {
            display: inline-flex;
            align-items: center;
            gap: 10px;
            min-height: 40px;
            padding: 0 15px;
            border-radius: 12px;
            color: #334155;
            font-size: 14px;
            text-decoration: none;
            white-space: nowrap;
        }
        .offers-tab:hover { background: #fff; }
        .offers-tab.is-active {
            background: #fff;
            color: #14283a;
            font-weight: 700;
        }
        .offers-tab-count {
            min-width: 24px;
            padding: 3px 7px;
            border-radius: 8px;
            background: #e9edf0;
            color: #536273;
            text-align: center;
            font-size: 12px;
            line-height: 1.2;
        }
        .offers-tab.is-active .offers-tab-count {
            background: #e8faf2;
            color: #008c67;
        }
        .offers-table-card {
            overflow: hidden;
            border: 1px solid var(--offers-line);
            border-radius: 20px;
            background: #fff;
        }
        .offers-table-scroll { overflow-x: auto; }
        .offers-table {
            width: 100%;
            min-width: 900px;
            border-collapse: collapse;
            text-align: left;
        }
        .offers-table th {
            padding: 18px 20px;
            border-bottom: 1px solid var(--offers-line);
            background: #fbfbfc;
            color: #596779;
            font-size: 13px;
            font-weight: 700;
            letter-spacing: .025em;
            text-transform: uppercase;
            white-space: nowrap;
        }
        .offers-table td {
            padding: 20px;
            border-bottom: 1px solid #eef0f2;
            vertical-align: middle;
        }
        .offers-table tbody tr:last-child td { border-bottom: 0; }
        .offer-crop-name { margin-bottom: 6px; font-weight: 700; }
        .offer-grade {
            display: inline-flex;
            align-items: center;
            padding: 6px 11px;
            border: 1px solid #b9f1dc;
            border-radius: 999px;
            background: #effbf6;
            color: #008c67;
            font-size: 12px;
            white-space: nowrap;
        }
        .offer-seller {
            margin-top: 5px;
            color: var(--offers-muted);
            font-size: 14px;
            white-space: nowrap;
        }
        .offer-number { white-space: nowrap; }
        .offer-rate { font-weight: 700; white-space: nowrap; }
        .offer-unit { color: var(--offers-muted); font-weight: 400; }
        .offer-total {
            display: inline-block;
            padding: 5px 12px;
            border: 1px solid #c5f3df;
            border-radius: 9px;
            background: var(--offers-green-bg);
            color: #007d60;
            font-weight: 700;
            white-space: nowrap;
        }
        .offer-validity { color: #64748b; white-space: nowrap; }
        .offer-status {
            display: inline-flex;
            align-items: center;
            gap: 8px;
            padding: 7px 12px;
            border: 1px solid #b9f1dc;
            border-radius: 999px;
            background: var(--offers-green-bg);
            color: #008c67;
            font-size: 13px;
            white-space: nowrap;
        }
        .offer-status::before {
            width: 8px;
            height: 8px;
            border-radius: 50%;
            background: currentColor;
            content: "";
        }
        .offer-status--pending { border-color: #f4dfaa; background: #fff9e9; color: #9a6b00; }
        .offer-status--lost,
        .offer-status--rejected,
        .offer-status--expired { border-color: #f4c9cf; background: #fff4f5; color: #bb4052; }
        .offer-actions { min-width: 160px; text-align: right; }
        .offer-view-link {
            display: inline-flex;
            align-items: center;
            justify-content: center;
            padding: 8px 15px;
            border: 1px solid var(--offers-line);
            border-radius: 999px;
            color: #172b3b;
            text-decoration: none;
            white-space: nowrap;
        }
        .offer-view-link:hover { border-color: #b7c3cf; background: #fafbfc; }
        .offer-deal-links {
            display: flex;
            justify-content: flex-end;
            gap: 10px;
            margin-top: 8px;
            font-size: 12px;
            white-space: nowrap;
        }
        .offer-deal-links a { color: #526579; }
        .offers-empty { padding: 42px 24px; text-align: center; }
        .offers-empty p { margin: 0 0 15px; color: #64748b; }
        .offers-empty a { color: #007d60; font-weight: 700; }
        .offers-table-footer {
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 18px;
            padding: 15px 20px;
            border-top: 1px solid var(--offers-line);
            background: #fbfbfc;
            color: #64748b;
            font-size: 14px;
        }
        .offers-private-note {
            display: inline-flex;
            align-items: center;
            gap: 8px;
            color: var(--offers-muted);
        }
        .offers-private-note svg { flex: none; color: #00a66f; }
        @media (max-width: 700px) {
            .offers-header { margin-bottom: 18px; }
            .offers-tabs { display: flex; width: 100%; }
            .offers-tab { flex: 1 1 auto; justify-content: center; padding: 0 10px; }
            .offers-table-footer { align-items: flex-start; flex-direction: column; }
        }
    </style>
</head>
<body>
    <?php render_nav('../'); ?>
    <section class="offers-page">
        <header class="offers-header">
            <h1>My Offers</h1>
            <p>Track the status and details of your submitted private offers.</p>
        </header>

        <?php if ($offers->isEmpty()): ?>
            <div class="offers-table-card offers-empty">
                <p>You have not placed any offers yet.</p>
                <a href="marketplace.php">Browse the marketplace and place your first offer</a>
            </div>
        <?php else: ?>
            <nav class="offers-tabs" aria-label="Filter offers by status">
                <?php foreach ($tabs as $filter => $label): ?>
                    <a class="offers-tab <?= $statusFilter === $filter ? 'is-active' : ''; ?>"
                       href="my_bids.php?status=<?= urlencode($filter); ?>"
                       <?= $statusFilter === $filter ? 'aria-current="page"' : ''; ?>>
                        <?= htmlspecialchars($label, ENT_QUOTES, 'UTF-8'); ?>
                        <span class="offers-tab-count"><?= $offerGroups[$filter]->count(); ?></span>
                    </a>
                <?php endforeach; ?>
            </nav>

            <section class="offers-table-card" aria-label="Submitted offers">
                <?php if ($visibleOffers->isEmpty()): ?>
                    <div class="offers-empty">
                        <p>No offers in this status yet.</p>
                    </div>
                <?php else: ?>
                    <div class="offers-table-scroll">
                        <table class="offers-table">
                            <thead>
                                <tr>
                                    <th>Crop lot &amp; grade</th>
                                    <th>Lot volume</th>
                                    <th>Your price</th>
                                    <th>Total offer value</th>
                                    <th>Valid until</th>
                                    <th>Status</th>
                                    <th>Action</th>
                                </tr>
                            </thead>
                            <tbody>
                                <?php foreach ($visibleOffers as $offer): ?>
                                    <?php
                                        $listing = $offer->listing;
                                        $cropName = $listing->stock->cycle->crop->crop_name ?? 'Crop';
                                        $farmer = $listing->stock->cycle->farmer;
                                        $farmerName = $farmer->full_name ?? 'Farmer';
                                        $sellerLocation = trim(implode(', ', array_filter([
                                            $farmer->city_municipality ?? null,
                                            $farmer->province ?? null,
                                        ])));
                                        $components = $listing->components;
                                        $grades = $components->isNotEmpty()
                                            ? $components->map(fn($component) => $gradeLabel($component->stock->quality_grade ?? null))->unique()->values()
                                            : collect([$gradeLabel($listing->stock->quality_grade ?? null)]);
                                        $displayGrade = $grades->count() > 1 ? 'Mixed grades' : $grades->first();
                                        $quantity = (float)($listing->quantity_kg ?? 0);
                                        $offeredPrice = (float)$offer->offered_price_per_kg;
                                        $totalOffer = $quantity * $offeredPrice;
                                        $status = $offerStatus($offer);
                                        $statusLabels = [
                                            'pending' => 'Pending',
                                            'accepted' => 'Awarded',
                                            'lost' => 'Lost the Bid',
                                            'rejected' => 'Rejected',
                                            'expired' => 'Expired',
                                        ];
                                        $statusLabel = $statusLabels[$status] ?? ucfirst($status);
                                        $deal = $offer->deals->first();
                                    ?>
                                    <tr>
                                        <td>
                                            <div class="offer-crop-name"><?= htmlspecialchars($cropName, ENT_QUOTES, 'UTF-8'); ?></div>
                                            <span class="offer-grade"><?= htmlspecialchars($displayGrade, ENT_QUOTES, 'UTF-8'); ?></span>
                                            <div class="offer-seller">
                                                <?= htmlspecialchars($farmerName, ENT_QUOTES, 'UTF-8'); ?>
                                                <?php if ($sellerLocation !== ''): ?>
                                                    · <?= htmlspecialchars($sellerLocation, ENT_QUOTES, 'UTF-8'); ?>
                                                <?php endif; ?>
                                            </div>
                                        </td>
                                        <td class="offer-number"><?= number_format($quantity, 2); ?> kg</td>
                                        <td class="offer-rate">₱<?= number_format($offeredPrice, 2); ?><span class="offer-unit">/kg</span></td>
                                        <td><span class="offer-total">₱<?= number_format($totalOffer, 2); ?></span></td>
                                        <td class="offer-validity">
                                            <?= $offer->valid_until ? htmlspecialchars($offer->valid_until->format('M j, Y'), ENT_QUOTES, 'UTF-8') : '—'; ?>
                                        </td>
                                        <td>
                                            <span class="offer-status offer-status--<?= htmlspecialchars($status, ENT_QUOTES, 'UTF-8'); ?>">
                                                <?= htmlspecialchars($statusLabel, ENT_QUOTES, 'UTF-8'); ?>
                                            </span>
                                        </td>
                                        <td class="offer-actions">
                                            <a class="offer-view-link" href="listing_details.php?id=<?= (int)$listing->id; ?>">View lot →</a>
                                            <?php if ($status === 'accepted' && $deal): ?>
                                                <div class="offer-deal-links">
                                                    <a href="../deal.php?id=<?= (int)$deal->id; ?>">Contract</a>
                                                    <a href="../payment.php?deal_id=<?= (int)$deal->id; ?>">Payment</a>
                                                    <a href="inspection.php?deal_id=<?= (int)$deal->id; ?>">Inspect</a>
                                                </div>
                                            <?php endif; ?>
                                        </td>
                                    </tr>
                                <?php endforeach; ?>
                            </tbody>
                        </table>
                    </div>
                <?php endif; ?>
                <footer class="offers-table-footer">
                    <span>Showing <strong><?= $visibleOffers->count(); ?></strong> of <strong><?= $offers->count(); ?></strong> submitted offers</span>
                    <span class="offers-private-note">
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                            <rect x="4" y="10" width="16" height="11" rx="2" stroke="currentColor" stroke-width="1.8"/>
                            <path d="M8 10V7a4 4 0 1 1 8 0v3" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>
                        </svg>
                        Private bids are visible only to you, the lot seller, and CropDirect admins
                    </span>
                </footer>
            </section>
        <?php endif; ?>
    </section>
</body>
</html>
