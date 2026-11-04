<?php
require_once __DIR__ . '/../init.php';

use App\Models\Document;

$user = require_role(['buyer'], '../');

$documents = Document::where('user_id', $user->id)->orderBy('id', 'desc')->get();
$userVerification = $user->verification ?? 'unverified';
?>
<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <title>CropDirect - Bidder Verification Status</title>
</head>
<body>
    <h1>Bidder Verification Status</h1>
    <?php render_nav('../'); ?>

    <h2>Account Verification Overview</h2>
    <table border="1" cellpadding="6" cellspacing="0">
        <tr>
            <td><strong>Bidder Name:</strong></td>
            <td><?= htmlspecialchars($user->full_name, ENT_QUOTES, 'UTF-8'); ?></td>
        </tr>
        <tr>
            <td><strong>Email:</strong></td>
            <td><?= htmlspecialchars($user->email, ENT_QUOTES, 'UTF-8'); ?></td>
        </tr>
        <tr>
            <td><strong>Overall Verification Status:</strong></td>
            <td>
                <?php if ($userVerification === 'verified' || $userVerification === 'approved'): ?>
                    <strong>APPROVED / VERIFIED</strong> - You are fully eligible to browse live crop listings and place private bids.
                <?php elseif ($userVerification === 'pending'): ?>
                    <strong>PENDING REVIEW</strong> - Your submitted documents are currently in queue for administrator review.
                <?php elseif ($userVerification === 'rejected'): ?>
                    <strong>REJECTED</strong> - Your submitted documentation was rejected or requires resubmission.
                <?php else: ?>
                    <strong>UNVERIFIED</strong> - You have not yet submitted documents for verification.
                <?php endif; ?>
            </td>
        </tr>
    </table>

    <br>
    <p>
        <a href="upload_id.php"><strong>Re-upload ID or Submit Additional Documents</strong></a> | 
        <a href="marketplace.php">Browse Marketplace</a> | 
        <a href="index.php">Bidder Dashboard</a>
    </p>

    <hr>
    <h2>Submitted Documents History</h2>
    <?php if ($documents->isEmpty()): ?>
        <p>No documents found on record. Please submit an ID to verify your account.</p>
        <p><a href="upload_id.php">Upload an ID now</a></p>
    <?php else: ?>
        <table border="1" cellpadding="6" cellspacing="0">
            <thead>
                <tr>
                    <th>Doc ID</th>
                    <th>Document Details</th>
                    <th>Status</th>
                    <th>Verified At</th>
                </tr>
            </thead>
            <tbody>
                <?php foreach ($documents as $doc): ?>
                    <tr>
                        <td>#<?= $doc->id; ?></td>
                        <td><?= htmlspecialchars($doc->document_type, ENT_QUOTES, 'UTF-8'); ?></td>
                        <td>
                            <strong><?= strtoupper(htmlspecialchars($doc->status ?? 'PENDING', ENT_QUOTES, 'UTF-8')); ?></strong>
                        </td>
                        <td><?= $doc->verified_at ? htmlspecialchars((string)$doc->verified_at, ENT_QUOTES, 'UTF-8') : 'Awaiting Review'; ?></td>
                    </tr>
                <?php endforeach; ?>
            </tbody>
        </table>
    <?php endif; ?>

    <hr>
    <p><small>&copy; <?= date('Y'); ?> CropDirect Verification Gateway</small></p>
</body>
</html>
