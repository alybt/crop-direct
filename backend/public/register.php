<?php
require_once __DIR__ . '/init.php';

use App\Models\User;
use Illuminate\Support\Facades\Hash;

$error = null;
$success = null;

if (($_SERVER['REQUEST_METHOD'] ?? 'GET') === 'POST') {
    $firstName = trim($_POST['first_name'] ?? '');
    $middleName = trim($_POST['middle_name'] ?? '');
    $lastName = trim($_POST['last_name'] ?? '');
    $email = trim($_POST['email'] ?? '');
    $password = $_POST['password'] ?? '';
    $passwordConfirm = $_POST['password_confirmation'] ?? '';
    $role = trim($_POST['role'] ?? 'buyer');

    // Validate inputs
    if (empty($firstName) || empty($lastName) || empty($email) || empty($password)) {
        $error = "Please fill in all required fields.";
    } elseif ($password !== $passwordConfirm) {
        $error = "Passwords do not match.";
    } elseif (strlen($password) < 6) {
        $error = "Password must be at least 6 characters.";
    } elseif (!filter_var($email, FILTER_VALIDATE_EMAIL)) {
        $error = "Please enter a valid email address.";
    } elseif (User::where('email', $email)->exists()) {
        $error = "An account with this email address already exists.";
    } elseif (!in_array($role, ['buyer', 'manager', 'admin'], true)) {
        $error = "Please choose a valid role (Bidder or Seller/Operator).";
    } else {
        $user = User::create([
            'first_name' => $firstName,
            'middle_name' => $middleName ?: null,
            'last_name' => $lastName,
            'email' => $email,
            'password' => Hash::make($password),
            'role' => $role,
            'verification' => 'pending',
        ]);

        session_regenerate_id(true);
        $_SESSION['user_id'] = $user->id;
        $_SESSION['user_name'] = $user->full_name;
        $_SESSION['user_email'] = $user->email;
        $_SESSION['user_role'] = $user->role;
        $_SESSION['user_verification'] = $user->verification;

        set_flash('success', "Registration successful! Welcome to CropDirect as a " . ($role === 'buyer' ? 'Bidder' : 'Seller / Operator') . ".");

        if ($role === 'buyer') {
            header("Location: buyer/upload_id.php");
            exit;
        } elseif ($role === 'manager') {
            header("Location: manager/index.php");
            exit;
        } else {
            header("Location: user/index.php");
            exit;
        }
    }
}
?>
<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <title>CropDirect - Registration & Role Selection</title>
</head>
<body>
    <h1>CropDirect - Role Selection & Registration</h1>
    <?php render_nav(''); ?>

    <?php if ($error): ?>
        <p><strong>Error:</strong> <?= htmlspecialchars($error, ENT_QUOTES, 'UTF-8'); ?></p>
        <hr>
    <?php endif; ?>

    <h2>Create a New Account</h2>
    <p>Please select your platform role and fill out the form below:</p>

    <form method="POST" action="register.php">
        <fieldset>
            <legend><strong>Step 1: Choose Your Role</strong></legend>
            <p>
                <label>
                    <input type="radio" name="role" value="buyer" <?= (!isset($_POST['role']) || $_POST['role'] === 'buyer') ? 'checked' : ''; ?>>
                    <strong>Bidder (Buyer):</strong> Browse crops, place private bids, negotiate deals, and inspect deliveries.
                </label>
            </p>
            <p>
                <label>
                    <input type="radio" name="role" value="manager" <?= (isset($_POST['role']) && $_POST['role'] === 'manager') ? 'checked' : ''; ?>>
                    <strong>Seller / Operator (Farm Manager):</strong> Track farming cycles, log puhunan costs, breakdown harvests, post listings, and review bids with net profit comparison.
                </label>
            </p>
        </fieldset>

        <br>

        <fieldset>
            <legend><strong>Step 2: Personal & Login Credentials</strong></legend>
            <p>
                <label for="first_name">First Name:*</label><br>
                <input type="text" id="first_name" name="first_name" value="<?= htmlspecialchars($_POST['first_name'] ?? '', ENT_QUOTES, 'UTF-8'); ?>" required>
            </p>

            <p>
                <label for="middle_name">Middle Name (Optional):</label><br>
                <input type="text" id="middle_name" name="middle_name" value="<?= htmlspecialchars($_POST['middle_name'] ?? '', ENT_QUOTES, 'UTF-8'); ?>">
            </p>

            <p>
                <label for="last_name">Last Name:*</label><br>
                <input type="text" id="last_name" name="last_name" value="<?= htmlspecialchars($_POST['last_name'] ?? '', ENT_QUOTES, 'UTF-8'); ?>" required>
            </p>

            <p>
                <label for="email">Email Address:*</label><br>
                <input type="email" id="email" name="email" value="<?= htmlspecialchars($_POST['email'] ?? '', ENT_QUOTES, 'UTF-8'); ?>" required>
            </p>

            <p>
                <label for="password">Password (minimum 6 characters):*</label><br>
                <input type="password" id="password" name="password" required>
            </p>

            <p>
                <label for="password_confirmation">Confirm Password:*</label><br>
                <input type="password" id="password_confirmation" name="password_confirmation" required>
            </p>
        </fieldset>

        <br>

        <p>
            <button type="submit">Complete Registration</button>
        </p>
    </form>

    <hr>
    <p>Already have an account? <a href="login.php">Log in here</a></p>

    <hr>
    <p><small>&copy; <?= date('Y'); ?> CropDirect System</small></p>
</body>
</html>
