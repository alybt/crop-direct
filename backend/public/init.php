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

    // Output UI/UX Styling and Left Sidebar Layout
    echo '<style>
        * { box-sizing: border-box; margin: 0; padding: 0; }
        body {
            font-family: system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Oxygen, Ubuntu, Cantarell, sans-serif;
            background-color: #FFF4E0;
            color: #1E2A2E;
            display: flex;
            min-height: 100vh;
        }
        .app-container {
            display: flex;
            width: 100%;
            min-height: 100vh;
        }
        /* Left Sidebar Styling (#0B3C49 Dark Teal) */
        .sidebar {
            width: 280px;
            background-color: #0B3C49;
            color: #FFFFFF;
            display: flex;
            flex-direction: column;
            position: fixed;
            top: 0;
            bottom: 0;
            left: 0;
            overflow-y: auto;
            box-shadow: 4px 0 15px rgba(0,0,0,0.1);
            z-index: 100;
        }
        .sidebar-brand {
            padding: 24px 20px;
            background-color: rgba(0,0,0,0.15);
            display: flex;
            align-items: center;
            gap: 12px;
            border-bottom: 1px solid rgba(255,255,255,0.1);
        }
        .sidebar-brand h2 {
            font-size: 1.25rem;
            color: #FFB627;
            font-weight: 700;
            letter-spacing: 0.5px;
        }
        .sidebar-user {
            padding: 16px 20px;
            background-color: rgba(27, 153, 139, 0.2);
            border-bottom: 1px solid rgba(255,255,255,0.1);
            font-size: 0.875rem;
        }
        .sidebar-user strong {
            color: #FFB627;
        }
        .sidebar-nav {
            padding: 20px 12px;
            display: flex;
            flex-direction: column;
            gap: 6px;
            flex-grow: 1;
        }
        .sidebar-nav a {
            color: #CFEFE9;
            text-decoration: none;
            padding: 10px 14px;
            border-radius: 6px;
            font-size: 0.9rem;
            transition: all 0.2s ease;
            display: flex;
            align-items: center;
            gap: 10px;
        }
        .sidebar-nav a:hover {
            background-color: #FF7A3D;
            color: #FFFFFF;
            transform: translateX(4px);
        }
        .sidebar-nav .nav-section-title {
            font-size: 0.75rem;
            text-transform: uppercase;
            letter-spacing: 1px;
            color: rgba(255,255,255,0.5);
            padding: 12px 14px 4px 14px;
            margin-top: 8px;
        }
        .logout-link {
            background-color: rgba(242, 92, 120, 0.2);
            color: #F25C78 !important;
            margin-top: auto;
        }
        .logout-link:hover {
            background-color: #F25C78 !important;
            color: #FFFFFF !important;
        }
        /* Main Content Area (#FFF4E0 Ivory Mist) */
        .main-content {
            margin-left: 280px;
            flex-grow: 1;
            padding: 40px;
            background-color: #FFF4E0;
            min-height: 100vh;
            display: flex;
            flex-direction: column;
        }
        /* UI Components & Cards (#CFEFE9 Frozen Water) */
        .dashboard-header {
            margin-bottom: 24px;
        }
        .dashboard-header h1 {
            color: #0B3C49;
            font-size: 2rem;
            margin-bottom: 8px;
        }
        .subtitle {
            color: rgba(30, 42, 46, 0.7);
            font-size: 1rem;
        }
        .card {
            background-color: #CFEFE9;
            border-radius: 12px;
            padding: 24px;
            margin-bottom: 24px;
            box-shadow: 0 4px 12px rgba(11, 60, 73, 0.05);
            border: 1px solid rgba(27, 153, 139, 0.2);
        }
        .card h3 {
            color: #0B3C49;
            margin-bottom: 16px;
            font-size: 1.25rem;
            border-bottom: 2px solid rgba(27, 153, 139, 0.3);
            padding-bottom: 8px;
        }
        /* Tables */
        .table-responsive {
            overflow-x: auto;
        }
        .data-table {
            width: 100%;
            border-collapse: collapse;
            background-color: #FFFFFF;
            border-radius: 8px;
            overflow: hidden;
            box-shadow: 0 2px 6px rgba(0,0,0,0.02);
        }
        .data-table th, .data-table td {
            padding: 12px 16px;
            text-align: left;
            border-bottom: 1px solid #E5E7EB;
            color: #1E2A2E;
            font-size: 0.9rem;
        }
        .data-table th {
            background-color: #0B3C49;
            color: #FFFFFF;
            font-weight: 600;
        }
        .data-table tr:hover {
            background-color: rgba(207, 239, 233, 0.3);
        }
        /* Badges & Buttons (#FFB627 Amber Flame, #FF7A3D Atomic Tangerine) */
        .badge {
            background-color: #1B998B;
            color: #FFFFFF;
            padding: 4px 10px;
            border-radius: 20px;
            font-size: 0.75rem;
            font-weight: 700;
            display: inline-block;
        }
        .role-badge {
            background-color: #0B3C49;
        }
        .verification-badge {
            background-color: #1B998B;
        }
        .btn-primary, .btn-primary-sm, .btn-sm, .btn-action {
            background-color: #FFB627;
            color: #1E2A2E;
            padding: 8px 16px;
            border-radius: 6px;
            text-decoration: none;
            font-weight: 600;
            display: inline-block;
            transition: background 0.2s, transform 0.1s;
            border: none;
            cursor: pointer;
            font-size: 0.85rem;
            box-shadow: 0 2px 4px rgba(0,0,0,0.05);
        }
        .btn-primary:hover, .btn-primary-sm:hover, .btn-sm:hover, .btn-action:hover {
            background-color: #FF7A3D;
            color: #FFFFFF;
        }
        .btn-sm, .btn-action {
            padding: 6px 12px;
            font-size: 0.8rem;
            margin-right: 4px;
            background-color: #FFB627;
        }
        .btn-sm.secondary {
            background-color: #FF7A3D;
            color: #FFFFFF;
        }
        .btn-sm.secondary:hover {
            background-color: #0B3C49;
        }
        .btn-text {
            color: #0B3C49;
            text-decoration: underline;
            font-size: 0.85rem;
            margin-left: 10px;
        }
        .btn-text:hover {
            color: #FF7A3D;
        }
        .action-links {
            margin-top: 8px;
            display: flex;
            gap: 8px;
            align-items: center;
        }
        .dashboard-links-list {
            list-style: none;
            display: grid;
            grid-template-columns: repeat(auto-fill, minmax(280px, 1fr));
            gap: 12px;
        }
        .dashboard-links-list li {
            background: #FFFFFF;
            padding: 12px 16px;
            border-radius: 8px;
            border-left: 4px solid #1B998B;
            transition: transform 0.2s, box-shadow 0.2s;
        }
        .dashboard-links-list li:hover {
            transform: translateY(-2px);
            box-shadow: 0 4px 10px rgba(0,0,0,0.05);
        }
        .dashboard-links-list a {
            color: #1E2A2E;
            text-decoration: none;
            display: block;
        }
        .dashboard-links-list a strong {
            color: #0B3C49;
        }
        /* Alerts */
        .alert-success {
            background-color: #1B998B;
            color: #FFFFFF;
            padding: 12px 16px;
            border-radius: 8px;
            margin-bottom: 20px;
            font-weight: 500;
        }
        .alert-error {
            background-color: #F25C78;
            color: #FFFFFF;
            padding: 12px 16px;
            border-radius: 8px;
            margin-bottom: 20px;
            font-weight: 500;
        }
        .site-footer {
            margin-top: auto;
            padding: 20px 0;
            text-align: center;
            color: rgba(30, 42, 46, 0.7);
            font-size: 0.85rem;
            border-top: 1px solid rgba(27, 153, 139, 0.2);
        }
    </style>';

    echo '<div class="app-container">';
    echo '<aside class="sidebar">';
    echo '<div class="sidebar-brand">';
    echo '<span>🌱</span>';
    echo '<h2>CropDirect</h2>';
    echo '</div>';

    if ($user) {
        echo '<div class="sidebar-user">';
        echo '<div>Logged in as: <strong>' . htmlspecialchars($user->full_name, ENT_QUOTES, 'UTF-8') . '</strong></div>';
        echo '<div style="font-size:0.8rem; opacity:0.8; margin-top:2px;">' . htmlspecialchars($user->email, ENT_QUOTES, 'UTF-8') . '</div>';
        echo '<div style="margin-top:6px; display:flex; gap:8px; font-size:0.75rem;">';
        echo '<span style="background:#1B998B; padding:2px 6px; border-radius:4px;">Role: ' . htmlspecialchars($user->role ?? 'user', ENT_QUOTES, 'UTF-8') . '</span>';
        echo '<span style="background:#FF7A3D; padding:2px 6px; border-radius:4px;">Status: ' . htmlspecialchars($user->verification ?? 'unverified', ENT_QUOTES, 'UTF-8') . '</span>';
        echo '</div>';
        echo '</div>';
    }

    echo '<nav class="sidebar-nav">';
    if (!$user) {
        echo '<a href="' . $relativeToPublic . 'login.php">Login</a>';
        echo '<a href="' . $relativeToPublic . 'register.php">Register / Role Selection</a>';
    } else {
        echo '<div class="nav-section-title">General</div>';
        echo '<a href="' . $relativeToPublic . 'user/index.php">User Dashboard</a>';

        if ($user->role === 'admin') {
            echo '<div class="nav-section-title">Administrator</div>';
            echo '<a href="' . $relativeToPublic . 'admin/index.php">Admin Dashboard</a>';
            echo '<a href="' . $relativeToPublic . 'admin/verification.php">Verification Review</a>';
        }

        if ($user->role === 'buyer' || $user->role === 'admin') {
            echo '<div class="nav-section-title">Bidder / Buyer</div>';
            echo '<a href="' . $relativeToPublic . 'buyer/index.php">Bidder Dashboard</a>';
            echo '<a href="' . $relativeToPublic . 'buyer/marketplace.php">Marketplace</a>';
            echo '<a href="' . $relativeToPublic . 'buyer/my_bids.php">My Bids</a>';
            echo '<a href="' . $relativeToPublic . 'buyer/inspection.php">Inspection & Final Price</a>';
            echo '<a href="' . $relativeToPublic . 'buyer/upload_id.php">Upload ID</a>';
            echo '<a href="' . $relativeToPublic . 'buyer/verification_status.php">Verification Status</a>';
        }

        if ($user->role === 'manager' || $user->role === 'admin') {
            echo '<div class="nav-section-title">Seller / Operator</div>';
            echo '<a href="' . $relativeToPublic . 'manager/index.php">Seller Dashboard</a>';
            echo '<a href="' . $relativeToPublic . 'manager/cycles.php">Farming Cycles</a>';
            echo '<a href="' . $relativeToPublic . 'manager/add_cycle.php">+ Add Cycle</a>';
            echo '<a href="' . $relativeToPublic . 'manager/log_puhunan.php">Log Puhunan</a>';
            echo '<a href="' . $relativeToPublic . 'manager/harvest_breakdown.php">Harvest Breakdown</a>';
            echo '<a href="' . $relativeToPublic . 'manager/post_listing.php">Post Listing</a>';
            echo '<a href="' . $relativeToPublic . 'manager/my_listings.php">My Listings</a>';
            echo '<a href="' . $relativeToPublic . 'manager/review_bids.php">Review Private Bids</a>';
            echo '<a href="' . $relativeToPublic . 'manager/inventory.php">Inventory Stockpile</a>';
        }

        echo '<div class="nav-section-title">Trade & Account</div>';
        echo '<a href="' . $relativeToPublic . 'deal.php">Deal & Negotiation</a>';
        echo '<a href="' . $relativeToPublic . 'payment.php">Payment</a>';
        echo '<a href="' . $relativeToPublic . 'receipt.php">Receipt & History</a>';
        echo '<a href="' . $relativeToPublic . 'user/role_select.php">Switch Role</a>';
        echo '<a href="' . $relativeToPublic . 'login.php?logout=1" class="logout-link">Log Out</a>';
    }
    echo '</nav>';
    echo '</aside>';

    echo '<main class="main-content">';

    $flashSuccess = get_flash('success');
    if ($flashSuccess) {
        echo '<div class="alert-success"><strong>Success:</strong> ' . htmlspecialchars($flashSuccess, ENT_QUOTES, 'UTF-8') . '</div>';
    }
    $flashError = get_flash('error');
    if ($flashError) {
        echo '<div class="alert-error"><strong>Error:</strong> ' . htmlspecialchars($flashError, ENT_QUOTES, 'UTF-8') . '</div>';
    }
}
