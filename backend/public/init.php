<?php

if (session_status() === PHP_SESSION_NONE) {
    session_start();
}

// Bootstrap Laravel Framework
require_once __DIR__ . '/../vendor/autoload.php';
$app = require_once __DIR__ . '/../bootstrap/app.php';
$kernel = $app->make(\Illuminate\Contracts\Console\Kernel::class);
$kernel->bootstrap();

use App\Models\User;

function set_flash(string $type, string $message): void
{
    $_SESSION['flash_' . $type] = $message;
}

function get_flash(string $type): ?string
{
    $key = 'flash_' . $type;
    if (isset($_SESSION[$key])) {
        $msg = $_SESSION[$key];
        unset($_SESSION[$key]);
        return $msg;
    }
    return null;
}

function current_user(): ?User
{
    if (empty($_SESSION['user_id'])) {
        return null;
    }
    $user = User::find($_SESSION['user_id']);
    if ($user) {
        $_SESSION['user_role'] = $user->role;
        $_SESSION['user_verification'] = $user->verification;
        $_SESSION['user_name'] = $user->full_name;
    }
    return $user;
}

function require_login(string $relativeToPublic = ''): User
{
    $user = current_user();
    if (!$user) {
        header('Location: ' . $relativeToPublic . 'login.php');
        exit;
    }
    return $user;
}

function require_role($roles, string $relativeToPublic = ''): User
{
    $user = require_login($relativeToPublic);
    $rolesArray = is_array($roles) ? $roles : [$roles];

    // Admin has access to everything
    if ($user->role === 'admin') {
        return $user;
    }

    if (!in_array($user->role, $rolesArray, true)) {
        http_response_code(403);
        echo '<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8"><title>403 Forbidden</title></head><body>';
        echo '<h1>403 Forbidden - Access Denied</h1><hr>';
        echo '<p>You do not have permission to access this area. Your current role is: <strong>' . htmlspecialchars((string)$user->role, ENT_QUOTES, 'UTF-8') . '</strong>.</p>';
        echo '<p><a href="' . $relativeToPublic . 'login.php">Back to Portal</a> | <a href="' . $relativeToPublic . 'user/index.php">User Dashboard</a> | <a href="' . $relativeToPublic . 'login.php?logout=1">Log Out</a></p>';
        echo '<hr><p><small>&copy; ' . date('Y') . ' CropDirect Portal</small></p>';
        echo '</body></html>';
        exit;
    }

    return $user;
}

function render_nav(string $relativeToPublic = ''): void
{
    $user = current_user();
    echo '<p>';
    if (!$user) {
        echo '<a href="' . $relativeToPublic . 'login.php">Login</a> | ';
        echo '<a href="' . $relativeToPublic . 'register.php">Register / Role Selection</a>';
    } else {
        echo 'Logged in as: <strong>' . htmlspecialchars($user->full_name, ENT_QUOTES, 'UTF-8') . '</strong> ';
        echo '(' . htmlspecialchars($user->email, ENT_QUOTES, 'UTF-8') . ') | ';
        echo 'Role: <strong>' . htmlspecialchars($user->role ?? 'user', ENT_QUOTES, 'UTF-8') . '</strong> | ';
        echo 'Status: <strong>' . htmlspecialchars($user->verification ?? 'unverified', ENT_QUOTES, 'UTF-8') . '</strong>';
        echo '</p>';
        echo '<p>';
        echo '<a href="' . $relativeToPublic . 'user/index.php">User Dashboard</a> | ';

        if ($user->role === 'admin') {
            echo '<a href="' . $relativeToPublic . 'admin/index.php">Admin Dashboard</a> | ';
            echo '<a href="' . $relativeToPublic . 'admin/verification.php">Verification Review</a> | ';
        }

        if ($user->role === 'buyer' || $user->role === 'admin') {
            echo '<a href="' . $relativeToPublic . 'buyer/index.php">Bidder Dashboard</a> | ';
            echo '<a href="' . $relativeToPublic . 'buyer/marketplace.php">Marketplace</a> | ';
            echo '<a href="' . $relativeToPublic . 'buyer/my_bids.php">My Bids</a> | ';
            echo '<a href="' . $relativeToPublic . 'buyer/inspection.php">Inspection & Final Price</a> | ';
            echo '<a href="' . $relativeToPublic . 'buyer/upload_id.php">Upload ID</a> | ';
            echo '<a href="' . $relativeToPublic . 'buyer/verification_status.php">Verification Status</a> | ';
        }

        if ($user->role === 'manager' || $user->role === 'admin') {
            echo '<a href="' . $relativeToPublic . 'manager/index.php">Seller Dashboard</a> | ';
            echo '<a href="' . $relativeToPublic . 'manager/cycles.php">Farming Cycles</a> | ';
            echo '<a href="' . $relativeToPublic . 'manager/add_cycle.php">+ Add Cycle</a> | ';
            echo '<a href="' . $relativeToPublic . 'manager/log_puhunan.php">Log Puhunan</a> | ';
            echo '<a href="' . $relativeToPublic . 'manager/harvest_breakdown.php">Harvest Breakdown</a> | ';
            echo '<a href="' . $relativeToPublic . 'manager/post_listing.php">Post Listing</a> | ';
            echo '<a href="' . $relativeToPublic . 'manager/my_listings.php">My Listings</a> | ';
            echo '<a href="' . $relativeToPublic . 'manager/review_bids.php">Review Private Bids</a> | ';
            echo '<a href="' . $relativeToPublic . 'manager/inventory.php">Inventory Stockpile</a> | ';
        }

        echo '<a href="' . $relativeToPublic . 'deal.php">Deal & Negotiation</a> | ';
        echo '<a href="' . $relativeToPublic . 'payment.php">Payment</a> | ';
        echo '<a href="' . $relativeToPublic . 'receipt.php">Receipt & History</a> | ';
        echo '<a href="' . $relativeToPublic . 'user/role_select.php">Switch Role</a> | ';
        echo '<a href="' . $relativeToPublic . 'login.php?logout=1">Log Out</a>';
    }
    echo '</p>';
    echo '<hr>';

    $flashSuccess = get_flash('success');
    if ($flashSuccess) {
        echo '<p><strong>Success:</strong> ' . htmlspecialchars($flashSuccess, ENT_QUOTES, 'UTF-8') . '</p><hr>';
    }
    $flashError = get_flash('error');
    if ($flashError) {
        echo '<p><strong>Error:</strong> ' . htmlspecialchars($flashError, ENT_QUOTES, 'UTF-8') . '</p><hr>';
    }
}
