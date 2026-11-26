<?php
require_once __DIR__ . '/../init.php';

use App\Models\Document;
use App\Models\Deal;

$user = require_login('../');

$documents = Document::where('user_id', $user->id)->orderBy('id', 'desc')->get();

$deals = Deal::whereHas('offer', function ($q) use ($user) {
    $q->where('buyer_id', $user->id)
      ->orWhereHas('listing.stock.cycle', function ($cq) use ($user) {
          $cq->where('farmer_id', $user->id);
      });
})->with(['offer.buyer', 'offer.listing.stock.cycle.crop', 'payments'])->orderBy('id', 'desc')->get();
?>
<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <title>CropDirect - User Dashboard</title>
</head>
<body>
    <?php render_nav('../'); ?>

    <div class="dashboard-header">
        <h1>User Profile & General Dashboard</h1>
        <p class="subtitle">Welcome, <?= htmlspecialchars($user->full_name, ENT_QUOTES, 'UTF-8'); ?>! This is your personal account portal on CropDirect.</p>
    </div>

    <!-- Account Profile Information -->
    <div class="card">
        <h3>Account Profile Information</h3>
        <div class="table-responsive">
            <table class="data-table">
                <tr>
                    <td><strong>User ID:</strong></td>
                    <td>#<?= $user->id; ?></td>
                </tr>
                <tr>
                    <td><strong>Full Name:</strong></td>
                    <td><?= htmlspecialchars($user->full_name, ENT_QUOTES, 'UTF-8'); ?></td>
                </tr>
                <tr>
                    <td><strong>Email Address:</strong></td>
                    <td><?= htmlspecialchars($user->email, ENT_QUOTES, 'UTF-8'); ?></td>
                </tr>
                <tr>
                    <td><strong>Current Account Role:</strong></td>
                    <td>
                        <span class="badge role-badge"><?= strtoupper(htmlspecialchars($user->role ?? 'USER', ENT_QUOTES, 'UTF-8')); ?></span>
                        <a href="role_select.php" class="btn-text">Switch or Change Role (Bidder vs Seller/Operator)</a>
                    </td>
                </tr>
                <tr>
                    <td><strong>Account Verification:</strong></td>
                    <td>
                        <span class="badge verification-badge"><?= strtoupper(htmlspecialchars($user->verification ?? 'UNVERIFIED', ENT_QUOTES, 'UTF-8')); ?></span>
                        <div class="action-links">
                            <a href="../buyer/upload_id.php" class="btn-sm">Upload ID / Documents</a>
                            <a href="../buyer/verification_status.php" class="btn-sm secondary">Check Status</a>
                        </div>
                    </td>
                </tr>
            </table>
        </div>
    </div>

    <!-- Dedicated Dashboards Available for Your Account -->
    <div class="card">
        <h3>Dedicated Dashboards Available for Your Account:</h3>
        <ul class="dashboard-links-list">
            <?php if ($user->role === 'buyer' || $user->role === 'admin'): ?>
                <li><a href="../buyer/index.php"><strong>Go to Bidder / Buyer Dashboard:</strong> Browse marketplace, manage private bids, confirm goods arrival</a></li>
            <?php endif; ?>

            <?php if ($user->role === 'manager' || $user->role === 'admin'): ?>
                <li><a href="../manager/index.php"><strong>Go to Seller / Operator Dashboard:</strong> Log puhunan, breakdown harvest, post listings, review bids, manage stockpile</a></li>
            <?php endif; ?>

            <?php if ($user->role === 'admin'): ?>
                <li><a href="../admin/index.php"><strong>Go to Administrator Dashboard:</strong> Platform statistics, verify documents, oversight</a></li>
            <?php endif; ?>

            <li><a href="role_select.php"><strong>Role Selection / Switcher:</strong> Switch between Bidder and Seller/Operator anytime</a></li>
            <li><a href="../deal.php"><strong>Deal & Contract Negotiation:</strong> Track and negotiate your trade agreements</a></li>
            <li><a href="../payment.php"><strong>Payments:</strong> Settle down payments and final balances</a></li>
            <li><a href="../receipt.php"><strong>Transaction History & Receipts:</strong> View completed purchases and invoices</a></li>
        </ul>
    </div>

    <!-- Your Identification & Verification Documents -->
    <div class="card">
        <h3>Your Identification & Verification Documents</h3>
        <?php if ($documents->isEmpty()): ?>
            <p>No verification documents on file. <a href="../buyer/upload_id.php" class="btn-primary-sm" style="display:inline-block; margin-top:8px;">Submit your verification documents here</a>.</p>
        <?php else: ?>
            <div class="table-responsive">
                <table class="data-table">
                    <thead>
                        <tr>
                            <th>Doc ID</th>
                            <th>Document Classification</th>
                            <th>Status</th>
                            <th>Verified Timestamp</th>
                        </tr>
                    </thead>
                    <tbody>
                        <?php foreach ($documents as $doc): ?>
                            <tr>
                                <td>#<?= $doc->id; ?></td>
                                <td><?= htmlspecialchars($doc->document_type, ENT_QUOTES, 'UTF-8'); ?></td>
                                <td><span class="badge"><?= strtoupper(htmlspecialchars($doc->status ?? 'PENDING', ENT_QUOTES, 'UTF-8')); ?></span></td>
                                <td><?= $doc->verified_at ? htmlspecialchars((string)$doc->verified_at, ENT_QUOTES, 'UTF-8') : 'Awaiting Admin Review'; ?></td>
                            </tr>
                        <?php endforeach; ?>
                    </tbody>
                </table>
            </div>
        <?php endif; ?>
    </div>

    <!-- Your Transactions & Negotiations -->
    <div class="card">
        <h3>Your Transactions & Negotiations</h3>
        <?php if ($deals->isEmpty()): ?>
            <p>No active trade contracts found.</p>
        <?php else: ?>
            <div class="table-responsive">
                <table class="data-table">
                    <thead>
                        <tr>
                            <th>Deal ID</th>
                            <th>Crop</th>
                            <th>Rate / kg</th>
                            <th>Total Value</th>
                            <th>Status</th>
                            <th>Actions</th>
                        </tr>
                    </thead>
                    <tbody>
                        <?php foreach ($deals as $d): ?>
                            <?php
                                $c = $d->offer->listing->stock->cycle->crop->crop_name ?? 'Crop';
                                $q = (float)($d->offer->listing->quantity_kg ?? 0);
                                $r = (float)($d->agree_price_per_kg ?: $d->agreed_price_per_kg);
                            ?>
                            <tr>
                                <td>#<?= $d->id; ?></td>
                                <td><?= htmlspecialchars($c, ENT_QUOTES, 'UTF-8'); ?></td>
                                <td>PHP <?= number_format($r, 2); ?></td>
                                <td>PHP <?= number_format($q * $r, 2); ?></td>
                                <td><span class="badge"><?= strtoupper(htmlspecialchars($d->status ?? 'ACTIVE', ENT_QUOTES, 'UTF-8')); ?></span></td>
                                <td>
                                    <a href="../deal.php?id=<?= $d->id; ?>" class="btn-action">Negotiation</a>
                                    <a href="../payment.php?deal_id=<?= $d->id; ?>" class="btn-action">Payment</a>
                                    <a href="../receipt.php?deal_id=<?= $d->id; ?>" class="btn-action">Receipt</a>
                                </td>
                            </tr>
                        <?php endforeach; ?>
                    </tbody>
                </table>
            </div>
        <?php endif; ?>
    </div>

    <footer class="site-footer">
        <p><small>&copy; <?= date('Y'); ?> CropDirect User Portal</small></p>
    </footer>
    </main></div>
</body>
</html>
