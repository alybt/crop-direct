<?php
require_once __DIR__ . '/init.php';

// Handle Logout
if (isset($_GET['logout'])) {
    $_SESSION = [];
    if (ini_get("session.use_cookies")) {
        $params = session_get_cookie_params();
        setcookie(
            session_name(),
            '',
            time() - 42000,
            $params["path"],
            $params["domain"],
            $params["secure"],
            $params["httponly"]
        );
    }
    session_destroy();
    header("Location: login.php");
    exit;
}

$error = null;
$success = null;

if (($_SERVER['REQUEST_METHOD'] ?? 'GET') === 'POST') {
    $email = trim($_POST['email'] ?? '');
    $password = $_POST['password'] ?? '';

    if (empty($email) || empty($password)) {
        $error = "Please provide both email and password.";
    } else {
        $user = \App\Models\User::where('email', $email)->first();

        if ($user && \Illuminate\Support\Facades\Hash::check($password, $user->password)) {
            session_regenerate_id(true);

            $_SESSION['user_id'] = $user->id;
            $_SESSION['user_name'] = $user->full_name;
            $_SESSION['user_email'] = $user->email;
            $_SESSION['user_role'] = $user->role;
            $_SESSION['user_verification'] = $user->verification;

            // Generate an API token for Sanctum
            $token = $user->createToken('web_login')->plainTextToken;
            $_SESSION['api_token'] = $token;

            // Redirect each user strictly to their separate dashboard folder
            if ($user->role === 'admin') {
                header("Location: admin/index.php");
                exit;
            } elseif ($user->role === 'buyer') {
                header("Location: buyer/index.php");
                exit;
            } elseif ($user->role === 'manager') {
                header("Location: manager/index.php");
                exit;
            } else {
                header("Location: user/index.php");
                exit;
            }
        } else {
            $error = "Invalid email or password.";
        }
    }
}

$currentUser = current_user();
?>
<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <title>CropDirect - Login</title>
</head>
<body>
    <h1>CropDirect Login</h1>
    <hr>

    <?php if ($error): ?>
        <p><strong>Error:</strong> <?= htmlspecialchars($error, ENT_QUOTES, 'UTF-8'); ?></p>
        <hr>
    <?php endif; ?>

    <?php if ($success): ?>
        <p><strong>Success:</strong> <?= htmlspecialchars($success, ENT_QUOTES, 'UTF-8'); ?></p>
        <hr>
    <?php endif; ?>

    <?php if ($currentUser): ?>
        <h2>Welcome back, <?= htmlspecialchars($currentUser->full_name, ENT_QUOTES, 'UTF-8'); ?>!</h2>
        <p>You are logged in as <strong><?= htmlspecialchars($currentUser->role ?? 'user', ENT_QUOTES, 'UTF-8'); ?></strong>.</p>

        <p>
            <?php if ($currentUser->role === 'admin'): ?>
                <a href="admin/index.php">Go to Admin Dashboard</a>
            <?php elseif ($currentUser->role === 'buyer'): ?>
                <a href="buyer/index.php">Go to Bidder / Buyer Dashboard</a>
            <?php elseif ($currentUser->role === 'manager'): ?>
                <a href="manager/index.php">Go to Seller / Operator Dashboard</a>
            <?php else: ?>
                <a href="user/index.php">Go to User Dashboard</a>
            <?php endif; ?>
            | <a href="user/index.php">User Profile</a>
            | <a href="user/role_select.php">Switch Role</a>
            | <a href="login.php?logout=1">Log Out</a>
        </p>

        <h3>Account Details</h3>
        <ul>
            <li><strong>User ID:</strong> <?= $currentUser->id; ?></li>
            <li><strong>Full Name:</strong> <?= htmlspecialchars($currentUser->full_name, ENT_QUOTES, 'UTF-8'); ?></li>
            <li><strong>Email:</strong> <?= htmlspecialchars($currentUser->email, ENT_QUOTES, 'UTF-8'); ?></li>
            <li><strong>Role:</strong> <?= htmlspecialchars($currentUser->role ?? 'user', ENT_QUOTES, 'UTF-8'); ?></li>
            <li><strong>Verification:</strong> <?= htmlspecialchars($currentUser->verification ?? 'unverified', ENT_QUOTES, 'UTF-8'); ?></li>
        </ul>
    <?php else: ?>
        <form method="POST" action="login.php">
            <p>
                <label for="email">Email Address:</label><br>
                <input type="email" id="email" name="email" value="<?= htmlspecialchars($_POST['email'] ?? '', ENT_QUOTES, 'UTF-8'); ?>" required autofocus>
            </p>

            <p>
                <label for="password">Password:</label><br>
                <input type="password" id="password" name="password" required>
            </p>

            <p>
                <button type="submit">Log In</button>
            </p>
        </form>

        <hr>
        <p>Do not have an account yet? <a href="register.php"><strong>Register here / Select Role</strong></a></p>

        <hr>
        <h3>Demo Accounts:</h3>
        <ul>
            <li><strong>Admin:</strong> admin@cropdirect.ph / password123 &rarr; <small>Accesses Admin Dashboard & Verification Review</small></li>
            <li><strong>Seller / Operator (Manager):</strong> manager@cropdirect.ph / password123 &rarr; <small>Accesses Seller Dashboard, Cost Log, Harvest Breakdown, Listings, Review Private Bids, Inventory</small></li>
            <li><strong>Bidder (Buyer):</strong> buyer@cropdirect.ph / password123 &rarr; <small>Accesses Bidder Dashboard, Marketplace, Bidding, Inspection</small></li>
        </ul>
    <?php endif; ?>

    <hr>
    <p><small>&copy; <?= date('Y'); ?> CropDirect Direct Agricultural Trade Platform</small></p>
</body>
</html>
