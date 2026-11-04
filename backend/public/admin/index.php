<?php
require_once __DIR__ . '/../init.php';

use App\Models\User;
use App\Models\Crop;
use App\Models\Worker;
use App\Models\Cycle;
use App\Models\Expense;
use App\Models\Result;
use App\Models\Stock;
use App\Models\Listing;
use App\Models\Offer;
use App\Models\Deal;
use App\Models\Payment;
use App\Models\Document;

$adminUser = require_role(['admin'], '../');

// Aggregate System Statistics
$totalUsers = User::count();
$adminCount = User::where('role', 'admin')->count();
$managerCount = User::where('role', 'manager')->count();
$buyerCount = User::where('role', 'buyer')->count();
$verifiedUsersCount = User::where('verification', 'verified')->orWhere('verification', 'approved')->count();
$pendingDocumentsCount = Document::where('status', 'pending')->count();

$totalCrops = Crop::count();
$totalWorkers = Worker::count();

$totalCycles = Cycle::count();
$activeCyclesCount = Cycle::where('status', 'active')->count();
$harvestedCyclesCount = Cycle::where('status', 'harvested')->count();

$totalHarvestedKg = Stock::sum('quantity_harvested_kg') ?? 0;
$totalRemainingKg = Stock::sum('quantity_remaining_kg') ?? 0;

$totalListings = Listing::count();
$activeListings = Listing::where('status', 'available')->orWhere('status', 'active')->count();
$totalOffers = Offer::count();
$totalDeals = Deal::count();

$totalPayments = Payment::count();
$totalPaymentAmount = Payment::sum('amount') ?? 0;

$totalPuhunan = Cycle::sum('total_puhunan') ?? 0;
$totalExpenses = Expense::sum('amount') ?? 0;
$totalRevenue = Result::sum('total_revenue') ?? 0;
$totalNetProfit = Result::sum('final_net_profit') ?? 0;

$recentUsers = User::orderBy('id', 'desc')->take(10)->get();
$recentDeals = Deal::with(['offer.buyer', 'offer.listing.stock.cycle.crop', 'offer.listing.stock.cycle.farmer'])->orderBy('id', 'desc')->take(10)->get();
$recentPayments = Payment::orderBy('id', 'desc')->take(10)->get();
?>
<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <title>CropDirect - Admin Dashboard</title>
</head>
<body>
    <h1>CropDirect - Admin Dashboard</h1>
    <?php render_nav('../'); ?>

    <h2>Administration Control Panel</h2>
    <p>
        System Status: <strong>ONLINE</strong> | 
        Pending Verifications: <strong><a href="verification.php"><?= $pendingDocumentsCount; ?> Document(s) Awaiting Review</a></strong>
    </p>

    <h2>Platform Statistics & Key Metrics</h2>
    <table border="1" cellpadding="6" cellspacing="0">
        <thead>
            <tr>
                <th>Category</th>
                <th>Metric Description</th>
                <th>Count / Aggregated Value</th>
            </tr>
        </thead>
        <tbody>
            <tr>
                <td rowspan="5"><strong>Users & Authentication</strong></td>
                <td>Total Registered Accounts</td>
                <td><?= $totalUsers; ?></td>
            </tr>
            <tr>
                <td>Administrators</td>
                <td><?= $adminCount; ?></td>
            </tr>
            <tr>
                <td>Sellers / Farm Operators (Managers)</td>
                <td><?= $managerCount; ?></td>
            </tr>
            <tr>
                <td>Bidders (Buyers)</td>
                <td><?= $buyerCount; ?></td>
            </tr>
            <tr>
                <td>Verified Accounts</td>
                <td><?= $verifiedUsersCount; ?> ( <a href="verification.php">Review Verification Queue</a> )</td>
            </tr>

            <tr>
                <td rowspan="4"><strong>Farming & Stockpile</strong></td>
                <td>Registered Crop Varieties</td>
                <td><?= $totalCrops; ?></td>
            </tr>
            <tr>
                <td>Hired Workers / Farm Laborers</td>
                <td><?= $totalWorkers; ?></td>
            </tr>
            <tr>
                <td>Total Farming Cycles</td>
                <td><?= $totalCycles; ?> (<?= $activeCyclesCount; ?> active, <?= $harvestedCyclesCount; ?> harvested)</td>
            </tr>
            <tr>
                <td>Total Harvest Volume vs Stockpile Balance</td>
                <td><?= number_format((float)$totalHarvestedKg, 2); ?> kg harvested / <?= number_format((float)$totalRemainingKg, 2); ?> kg remaining</td>
            </tr>

            <tr>
                <td rowspan="4"><strong>Marketplace & Bids</strong></td>
                <td>Total Produce Listings</td>
                <td><?= $totalListings; ?> (<?= $activeListings; ?> active)</td>
            </tr>
            <tr>
                <td>Total Private Bids Submitted</td>
                <td><?= $totalOffers; ?></td>
            </tr>
            <tr>
                <td>Finalized Trade Contracts (Deals)</td>
                <td><?= $totalDeals; ?></td>
            </tr>
            <tr>
                <td>Settled Payments Volume</td>
                <td><?= $totalPayments; ?> transactions (PHP <?= number_format((float)$totalPaymentAmount, 2); ?>)</td>
            </tr>

            <tr>
                <td rowspan="4"><strong>Financial Overview</strong></td>
                <td>Total Agricultural Capital (Puhunan)</td>
                <td>PHP <?= number_format((float)$totalPuhunan, 2); ?></td>
            </tr>
            <tr>
                <td>Total Recorded Farm Expenses</td>
                <td>PHP <?= number_format((float)$totalExpenses, 2); ?></td>
            </tr>
            <tr>
                <td>Recorded Gross Harvest Revenue</td>
                <td>PHP <?= number_format((float)$totalRevenue, 2); ?></td>
            </tr>
            <tr>
                <td>Total Net Producer Profit</td>
                <td>PHP <?= number_format((float)$totalNetProfit, 2); ?></td>
            </tr>
        </tbody>
    </table>

    <hr>
    <h2>Admin Management Shortcuts</h2>
    <ul>
        <li><a href="verification.php"><strong>21. Verification Review:</strong> Approve or reject bidder identification and business permits</a></li>
        <li><a href="../manager/index.php"><strong>Seller Dashboard Preview:</strong> View seller view</a></li>
        <li><a href="../buyer/index.php"><strong>Bidder Dashboard Preview:</strong> View bidder view</a></li>
        <li><a href="../deal.php"><strong>All Deals & Contracts:</strong> Full system negotiation log</a></li>
        <li><a href="../payment.php"><strong>Payments Ledger:</strong> Down payments and final payment settlement ledger</a></li>
        <li><a href="../receipt.php"><strong>Receipts & Auditing:</strong> View generated official transaction receipts</a></li>
    </ul>

    <hr>
    <h2>Recent Registered Users</h2>
    <table border="1" cellpadding="6" cellspacing="0">
        <thead>
            <tr>
                <th>ID</th>
                <th>Full Name</th>
                <th>Email</th>
                <th>Role</th>
                <th>Verification Status</th>
            </tr>
        </thead>
        <tbody>
            <?php foreach ($recentUsers as $u): ?>
                <tr>
                    <td>#<?= $u->id; ?></td>
                    <td><?= htmlspecialchars($u->full_name, ENT_QUOTES, 'UTF-8'); ?></td>
                    <td><?= htmlspecialchars($u->email, ENT_QUOTES, 'UTF-8'); ?></td>
                    <td><?= htmlspecialchars($u->role ?? 'user', ENT_QUOTES, 'UTF-8'); ?></td>
                    <td><?= strtoupper(htmlspecialchars($u->verification ?? 'UNVERIFIED', ENT_QUOTES, 'UTF-8')); ?></td>
                </tr>
            <?php endforeach; ?>
        </tbody>
    </table>

    <hr>
    <h2>Recent Marketplace Deals</h2>
    <table border="1" cellpadding="6" cellspacing="0">
        <thead>
            <tr>
                <th>Deal ID</th>
                <th>Crop</th>
                <th>Seller</th>
                <th>Buyer</th>
                <th>Agreed Rate</th>
                <th>Delivery Date</th>
                <th>Status</th>
                <th>Action</th>
            </tr>
        </thead>
        <tbody>
            <?php foreach ($recentDeals as $d): ?>
                <tr>
                    <td>#<?= $d->id; ?></td>
                    <td><?= htmlspecialchars($d->offer->listing->stock->cycle->crop->crop_name ?? 'Crop', ENT_QUOTES, 'UTF-8'); ?></td>
                    <td><?= htmlspecialchars($d->offer->listing->stock->cycle->farmer->full_name ?? 'Seller', ENT_QUOTES, 'UTF-8'); ?></td>
                    <td><?= htmlspecialchars($d->offer->buyer->full_name ?? 'Buyer', ENT_QUOTES, 'UTF-8'); ?></td>
                    <td>PHP <?= number_format((float)($d->agree_price_per_kg ?: $d->agreed_price_per_kg), 2); ?>/kg</td>
                    <td><?= htmlspecialchars((string)$d->delivery_date, ENT_QUOTES, 'UTF-8'); ?></td>
                    <td><?= strtoupper(htmlspecialchars($d->status ?? 'ACTIVE', ENT_QUOTES, 'UTF-8')); ?></td>
                    <td><a href="../deal.php?id=<?= $d->id; ?>">View Details</a></td>
                </tr>
            <?php endforeach; ?>
        </tbody>
    </table>

    <hr>
    <p><small>&copy; <?= date('Y'); ?> CropDirect System Administration</small></p>
</body>
</html>
