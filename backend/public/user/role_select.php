<?php
require_once __DIR__ . '/../init.php';

$user = require_login('../');

if (($_SERVER['REQUEST_METHOD'] ?? 'GET') === 'POST' && isset($_POST['action']) && $_POST['action'] === 'update_role') {
    $newRole = trim($_POST['role'] ?? '');

    $allowedRoles = ['buyer', 'manager'];
    if ($user->role === 'admin') {
        $allowedRoles[] = 'admin';
    }

    if (!in_array($newRole, $allowedRoles, true)) {
        set_flash('error', "Invalid role selected.");
    } else {
        $user->role = $newRole;
        $user->save();
        $_SESSION['user_role'] = $newRole;

        $roleTitle = ($newRole === 'buyer') ? 'Bidder (Buyer)' : (($newRole === 'manager') ? 'Seller / Operator (Farm Manager)' : 'Administrator');
        set_flash('success', "Your role has been updated to {$roleTitle}. Welcome to your dedicated dashboard!");

        if ($newRole === 'buyer') {
            header("Location: ../buyer/index.php");
            exit;
        } elseif ($newRole === 'manager') {
            header("Location: ../manager/index.php");
            exit;
        } else {
            header("Location: ../admin/index.php");
            exit;
        }
    }
}
?>
<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <title>CropDirect - Role Selection</title>
</head>
<body>
    <h1>Role Selection & Switcher</h1>
    <?php render_nav('../'); ?>

    <h2>Choose Your Platform Role</h2>
    <p>Current Role: <strong><?= strtoupper(htmlspecialchars($user->role ?? 'USER', ENT_QUOTES, 'UTF-8')); ?></strong></p>
    <p>Select whether you want to participate as a produce buyer (Bidder) or a farm producer (Seller/Operator):</p>

    <form method="POST" action="role_select.php">
        <input type="hidden" name="action" value="update_role">

        <fieldset>
            <legend><strong>Select Operational Role</strong></legend>

            <p>
                <label>
                    <input type="radio" name="role" value="buyer" <?= $user->role === 'buyer' ? 'checked' : ''; ?>>
                    <strong>Bidder (Buyer):</strong> Browse live marketplace listings, place private bids, negotiate contracts, and inspect deliveries upon arrival.
                </label>
            </p>

            <p>
                <label>
                    <input type="radio" name="role" value="manager" <?= $user->role === 'manager' ? 'checked' : ''; ?>>
                    <strong>Seller / Operator (Farm Manager):</strong> Record production expenses (Puhunan), categorize harvest into stock lots, publish listings, evaluate buyer offers with true net profit comparison, and manage stockpile inventory.
                </label>
            </p>

            <?php if ($user->role === 'admin'): ?>
                <p>
                    <label>
                        <input type="radio" name="role" value="admin" checked>
                        <strong>Administrator:</strong> Platform statistics, document review, and system auditing.
                    </label>
                </p>
            <?php endif; ?>

            <br>
            <p>
                <button type="submit">Confirm & Switch to Selected Dashboard</button>
            </p>
        </fieldset>
    </form>

    <hr>
    <p>
        <a href="index.php">&larr; Return to User Dashboard</a>
    </p>

    <hr>
    <p><small>&copy; <?= date('Y'); ?> CropDirect Role Provisioning</small></p>
</body>
</html>
