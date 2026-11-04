<?php
require_once __DIR__ . '/../init.php';

use App\Models\Document;
use App\Models\User;

$user = require_role(['admin'], '../');

// Handle Document Approval / Rejection
if (($_SERVER['REQUEST_METHOD'] ?? 'GET') === 'POST' && isset($_POST['action'])) {
    $docId = (int)($_POST['document_id'] ?? 0);
    $document = Document::with('user')->find($docId);

    if (!$document) {
        set_flash('error', "Document not found.");
    } else {
        $docOwner = $document->user;
        if ($_POST['action'] === 'approve_document') {
            $document->status = 'approved';
            $document->verified_at = now();
            $document->save();

            if ($docOwner) {
                $docOwner->verification = 'verified';
                $docOwner->save();
            }
            set_flash('success', "Document #{$document->id} approved! User {$docOwner->full_name} is now verified.");
        } elseif ($_POST['action'] === 'reject_document') {
            $document->status = 'rejected';
            $document->verified_at = now();
            $document->save();

            if ($docOwner) {
                $docOwner->verification = 'rejected';
                $docOwner->save();
            }
            set_flash('success', "Document #{$document->id} rejected for user {$docOwner->full_name}.");
        }
    }
    header("Location: verification.php");
    exit;
}

$pendingDocuments = Document::with('user')->where('status', 'pending')->orderBy('id', 'desc')->get();
$allDocuments = Document::with('user')->orderBy('id', 'desc')->get();
?>
<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <title>CropDirect - Admin Verification Review</title>
</head>
<body>
    <h1>Admin Verification Review</h1>
    <?php render_nav('../'); ?>

    <h2>Pending Bidder & User Verifications</h2>
    <p>Review submitted identification documents and approve or reject accounts to ensure trust and authenticity.</p>

    <?php if ($pendingDocuments->isEmpty()): ?>
        <p><strong>No documents currently pending review.</strong> All accounts are up-to-date.</p>
    <?php else: ?>
        <table border="1" cellpadding="6" cellspacing="0">
            <thead>
                <tr>
                    <th>Doc ID</th>
                    <th>Applicant Name</th>
                    <th>Email</th>
                    <th>Role</th>
                    <th>Document Classification / Reference</th>
                    <th>Submitted Status</th>
                    <th>Actions</th>
                </tr>
            </thead>
            <tbody>
                <?php foreach ($pendingDocuments as $doc): ?>
                    <?php $applicant = $doc->user; ?>
                    <tr>
                        <td>#<?= $doc->id; ?></td>
                        <td><?= htmlspecialchars($applicant->full_name ?? 'N/A', ENT_QUOTES, 'UTF-8'); ?></td>
                        <td><?= htmlspecialchars($applicant->email ?? 'N/A', ENT_QUOTES, 'UTF-8'); ?></td>
                        <td><?= strtoupper(htmlspecialchars($applicant->role ?? 'USER', ENT_QUOTES, 'UTF-8')); ?></td>
                        <td><strong><?= htmlspecialchars($doc->document_type, ENT_QUOTES, 'UTF-8'); ?></strong></td>
                        <td><strong><?= strtoupper(htmlspecialchars($doc->status ?? 'PENDING', ENT_QUOTES, 'UTF-8')); ?></strong></td>
                        <td>
                            <form method="POST" action="verification.php">
                                <input type="hidden" name="action" value="approve_document">
                                <input type="hidden" name="document_id" value="<?= $doc->id; ?>">
                                <button type="submit">Approve ID & Verify User</button>
                            </form>
                            &nbsp;
                            <form method="POST" action="verification.php">
                                <input type="hidden" name="action" value="reject_document">
                                <input type="hidden" name="document_id" value="<?= $doc->id; ?>">
                                <button type="submit" onclick="return confirm('Are you sure you want to reject this verification document?');">Reject Document</button>
                            </form>
                        </td>
                    </tr>
                <?php endforeach; ?>
            </tbody>
        </table>
    <?php endif; ?>

    <hr>
    <h2>All Documents Verification History</h2>
    <table border="1" cellpadding="6" cellspacing="0">
        <thead>
            <tr>
                <th>Doc ID</th>
                <th>User</th>
                <th>Role</th>
                <th>Document Details</th>
                <th>Verification Status</th>
                <th>Reviewed At</th>
                <th>Action</th>
            </tr>
        </thead>
        <tbody>
            <?php foreach ($allDocuments as $d): ?>
                <?php $u = $d->user; ?>
                <tr>
                    <td>#<?= $d->id; ?></td>
                    <td><?= htmlspecialchars($u->full_name ?? 'N/A', ENT_QUOTES, 'UTF-8'); ?> (<?= htmlspecialchars($u->email ?? '', ENT_QUOTES, 'UTF-8'); ?>)</td>
                    <td><?= htmlspecialchars($u->role ?? 'user', ENT_QUOTES, 'UTF-8'); ?></td>
                    <td><?= htmlspecialchars($d->document_type, ENT_QUOTES, 'UTF-8'); ?></td>
                    <td><strong><?= strtoupper(htmlspecialchars($d->status ?? 'PENDING', ENT_QUOTES, 'UTF-8')); ?></strong></td>
                    <td><?= $d->verified_at ? htmlspecialchars((string)$d->verified_at, ENT_QUOTES, 'UTF-8') : 'Pending'; ?></td>
                    <td>
                        <?php if ($d->status === 'approved'): ?>
                            <form method="POST" action="verification.php">
                                <input type="hidden" name="action" value="reject_document">
                                <input type="hidden" name="document_id" value="<?= $d->id; ?>">
                                <button type="submit">Revoke / Reject</button>
                            </form>
                        <?php else: ?>
                            <form method="POST" action="verification.php">
                                <input type="hidden" name="action" value="approve_document">
                                <input type="hidden" name="document_id" value="<?= $d->id; ?>">
                                <button type="submit">Approve & Verify</button>
                            </form>
                        <?php endif; ?>
                    </td>
                </tr>
            <?php endforeach; ?>
        </tbody>
    </table>

    <hr>
    <p>
        <a href="index.php">&larr; Return to Admin Dashboard</a>
    </p>

    <hr>
    <p><small>&copy; <?= date('Y'); ?> CropDirect Compliance Authority</small></p>
</body>
</html>
