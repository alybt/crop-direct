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

function e($v): string { return htmlspecialchars((string)$v, ENT_QUOTES, 'UTF-8'); }

$icons = [
    'leaf'  => '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M11 20A7 7 0 0 1 9.8 6.1C15.5 5 17 4.5 19 2c1 2 2 4.2 2 8 0 5.5-4.8 10-10 10Z"/><path d="M2 21c0-3 1.9-5.5 6-7"/></svg>',
    'bid'   => '<svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>',
    'farm'  => '<svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M11 20A7 7 0 0 1 9.8 6.1C15.5 5 17 4.5 19 2c1 2 2 4.2 2 8 0 5.5-4.8 10-10 10Z"/><path d="M2 21c0-3 1.9-5.5 6-7"/></svg>',
    'shield'=> '<svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3 4 6v6c0 4.5 3.4 8 8 9 4.6-1 8-4.5 8-9V6l-8-3Z"/><path d="m9 12 2 2 4-4"/></svg>',
    'check' => '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5 12 5 5 9-10"/></svg>',
];
?>
<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>CropDirect - Role Selection</title>
    <link rel="preconnect" href="https://fonts.googleapis.com">
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
    <link href="https://fonts.googleapis.com/css2?family=Bricolage+Grotesque:wght@600;700;800&family=DM+Sans:wght@400;500;700&display=swap" rel="stylesheet">
    <style>
        :root {
            --ivory: #FFF4E0; --frozen: #CFEFE9; --amber: #FFB627; --tangerine: #FF7A3D;
            --pink: #F25C78; --verdigris: #1B998B; --teal: #0B3C49; --jet: #1E2A2E;
            --jet-70: rgba(30, 42, 46, .7);
            --line: rgba(11, 60, 73, .14);
            --radius: 16px;
            --shadow: 0 1px 2px rgba(11, 60, 73, .08), 0 8px 24px -12px rgba(11, 60, 73, .25);
            --font-head: "Bricolage Grotesque", "Segoe UI", system-ui, sans-serif;
            --font-body: "DM Sans", "Segoe UI", system-ui, -apple-system, sans-serif;
        }
        *, *::before, *::after { box-sizing: border-box; }
        html { -webkit-text-size-adjust: 100%; }
        body { margin: 0; min-height: 100vh; display: flex; flex-direction: column; background: var(--ivory); color: var(--jet); font-family: var(--font-body); font-size: 1rem; line-height: 1.55; }
        h1, h2, h3 { font-family: var(--font-head); color: var(--teal); line-height: 1.15; margin: 0; }
        a { color: var(--teal); }
        :focus-visible { outline: 3px solid var(--teal); outline-offset: 2px; border-radius: 6px; }

        /* Navbar */
        .topbar { background: var(--teal); color: var(--ivory); box-shadow: 0 2px 12px rgba(11, 60, 73, .25); }
        .topbar-inner { max-width: 1180px; margin: 0 auto; padding: .6rem 1.25rem; display: flex; align-items: center; flex-wrap: wrap; gap: .35rem 1rem; }
        .brand { order: 1; display: flex; align-items: center; gap: .5rem; font-family: var(--font-head); font-weight: 800; font-size: 1.15rem; color: var(--ivory); text-decoration: none; }
        .brand-mark { width: 30px; height: 30px; display: grid; place-items: center; background: var(--amber); border-radius: 9px; color: var(--teal); }
        .brand-mark svg { width: 18px; height: 18px; }
        .nav-slot { display: contents; }
        .nav-slot hr, .nav-slot br { display: none; }
        .nav-slot > *:not(nav):not(ul):not(hr) { order: 2; margin: 0 0 0 auto; font-size: .8rem; line-height: 1.3; color: rgba(255, 244, 224, .82); }
        .nav-slot strong, .nav-slot b { color: var(--ivory); }
        .nav-slot nav, .nav-slot ul { order: 3; flex: 1 0 100%; display: flex; flex-wrap: wrap; align-items: center; gap: .15rem .25rem; margin: 0; padding: 0; list-style: none; font-size: 0; }
        .nav-slot li { display: contents; }
        .nav-slot a { display: inline-block; padding: .3rem .65rem; border-radius: 999px; color: var(--ivory); text-decoration: none; font-weight: 500; font-size: .84rem; line-height: 1.3; transition: background .15s, color .15s; }
        .nav-slot a:hover { background: var(--tangerine); color: var(--jet); }

        /* Layout */
        main { width: 100%; max-width: 1180px; margin: 0 auto; padding: 2rem 1.25rem 3rem; flex: 1; }
        .page-head { margin-bottom: 1.75rem; }
        .page-head h1 { font-size: clamp(1.9rem, 4vw, 2.7rem); font-weight: 800; letter-spacing: -.02em; }
        .page-head p { margin: .5rem 0 0; max-width: 60ch; color: var(--jet-70); }
        .current { display: inline-flex; align-items: center; gap: .5rem; margin-top: 1rem; padding: .35rem .85rem; border-radius: 999px; background: var(--frozen); font-size: .85rem; font-weight: 500; }
        .current strong { color: var(--teal); letter-spacing: .04em; }
        .current::before { content: ""; width: 8px; height: 8px; border-radius: 50%; background: var(--verdigris); }
        .crumb { display: inline-flex; align-items: center; gap: .4rem; margin-top: 1.75rem; font-weight: 700; font-size: .9rem; text-decoration: none; }
        .crumb:hover { color: var(--tangerine); }

        /* Buttons */
        .btn { display: inline-flex; align-items: center; justify-content: center; gap: .5rem; min-height: 48px; padding: .7rem 1.4rem; border: 0; border-radius: 12px; font: 700 1rem/1 var(--font-body); text-decoration: none; cursor: pointer; transition: background .15s, transform .1s; }
        .btn:active { transform: translateY(1px); }
        .btn-primary { background: var(--amber); color: var(--teal); box-shadow: 0 4px 0 rgba(11, 60, 73, .18); }
        .btn-primary:hover { background: var(--tangerine); color: var(--jet); }

        /* Role cards */
        .roles { display: grid; grid-template-columns: repeat(auto-fit, minmax(260px, 1fr)); gap: 1.25rem; border: 0; padding: 0; margin: 0; }
        .roles legend { padding: 0; margin-bottom: 1rem; font: 700 1.5rem var(--font-head); color: var(--teal); }
        .role { position: relative; display: block; cursor: pointer; }
        .role input { position: absolute; opacity: 0; inset: 0; width: 100%; height: 100%; margin: 0; cursor: pointer; }
        .role-body { height: 100%; display: flex; flex-direction: column; gap: 1rem; padding: 1.4rem; background: var(--frozen); border-radius: var(--radius); border: 3px solid transparent; border-top: 6px solid var(--verdigris); box-shadow: var(--shadow); transition: border-color .15s, transform .15s, background .15s; }
        .role.seller .role-body { border-top-color: var(--amber); }
        .role.admin .role-body { border-top-color: var(--teal); }
        .role:hover .role-body { transform: translateY(-2px); border-color: var(--tangerine); border-top-color: var(--tangerine); }
        .role input:focus-visible + .role-body { outline: 3px solid var(--teal); outline-offset: 3px; }
        .role input:checked + .role-body { border-color: var(--teal); border-top-color: var(--teal); background: #fff; }
        .role-top { display: flex; justify-content: space-between; align-items: flex-start; gap: .75rem; }
        .role-icon { width: 52px; height: 52px; display: grid; place-items: center; border-radius: 14px; background: var(--ivory); color: var(--verdigris); }
        .role-tick { width: 28px; height: 28px; display: grid; place-items: center; border-radius: 50%; border: 2px solid rgba(11, 60, 73, .25); color: transparent; transition: background .15s, color .15s, border-color .15s; }
        .role input:checked + .role-body .role-tick { background: var(--verdigris); border-color: var(--verdigris); color: #fff; }
        .role-body h2 { font-size: 1.35rem; }
        .role-body p { margin: 0; color: var(--jet-70); font-size: .95rem; }
        .tag { align-self: flex-start; display: inline-block; padding: .2rem .6rem; border-radius: 8px; background: var(--pink); color: var(--jet); font-size: .78rem; font-weight: 700; }
        .tag.on { background: var(--verdigris); color: #fff; }

        .confirm { display: flex; align-items: center; gap: 1rem; flex-wrap: wrap; margin-top: 1.75rem; }
        .confirm span { font-size: .88rem; color: var(--jet-70); }

        /* Footer */
        .footer { background: var(--jet); color: rgba(255, 244, 224, .78); font-size: .9rem; }
        .footer-inner { max-width: 1180px; margin: 0 auto; padding: 1.4rem 1.25rem; display: flex; justify-content: space-between; flex-wrap: wrap; gap: .5rem 1rem; }
        .footer strong { color: var(--amber); font-family: var(--font-head); }

        @media (max-width: 480px) {
            main { padding-top: 1.5rem; }
            .confirm .btn { width: 100%; }
        }
        @media (prefers-reduced-motion: reduce) { * { transition: none !important; } .role:hover .role-body { transform: none; } }
    </style>
</head>
<body>

<header class="topbar">
    <div class="topbar-inner">
        <a class="brand" href="index.php">
            <span class="brand-mark"><?= $icons['leaf']; ?></span>
            CropDirect
        </a>
        <div class="nav-slot">
            <?php render_nav('../'); ?>
        </div>
    </div>
</header>

<main>
    <div class="page-head">
        <h1>Choose your platform role</h1>
        <p>Select whether you want to participate as a produce buyer (bidder) or as a farm producer (seller / operator). You can switch at any time.</p>
        <span class="current">Current role: <strong><?= e(strtoupper($user->role ?? 'USER')); ?></strong></span>
    </div>

    <form method="POST" action="role_select.php">
        <input type="hidden" name="action" value="update_role">

        <fieldset class="roles">
            <legend>Select operational role</legend>

            <label class="role buyer">
                <input type="radio" name="role" value="buyer" <?= $user->role === 'buyer' ? 'checked' : ''; ?>>
                <span class="role-body">
                    <span class="role-top">
                        <span class="role-icon"><?= $icons['bid']; ?></span>
                        <span class="role-tick"><?= $icons['check']; ?></span>
                    </span>
                    <h2>Bidder (Buyer)</h2>
                    <p>Browse live marketplace listings, place private bids, negotiate contracts, and inspect deliveries upon arrival.</p>
                    <?php if ($user->role === 'buyer'): ?><span class="tag on">Current role</span><?php endif; ?>
                </span>
            </label>

            <label class="role seller">
                <input type="radio" name="role" value="manager" <?= $user->role === 'manager' ? 'checked' : ''; ?>>
                <span class="role-body">
                    <span class="role-top">
                        <span class="role-icon"><?= $icons['farm']; ?></span>
                        <span class="role-tick"><?= $icons['check']; ?></span>
                    </span>
                    <h2>Seller / Operator (Farm Manager)</h2>
                    <p>Record production expenses (Puhunan), categorize harvest into stock lots, publish listings, evaluate buyer offers with true net profit comparison, and manage stockpile inventory.</p>
                    <?php if ($user->role === 'manager'): ?><span class="tag on">Current role</span><?php endif; ?>
                </span>
            </label>

            <?php if ($user->role === 'admin'): ?>
                <label class="role admin">
                    <input type="radio" name="role" value="admin" checked>
                    <span class="role-body">
                        <span class="role-top">
                            <span class="role-icon"><?= $icons['shield']; ?></span>
                            <span class="role-tick"><?= $icons['check']; ?></span>
                        </span>
                        <h2>Administrator</h2>
                        <p>Platform statistics, document review, and system auditing.</p>
                        <span class="tag on">Current role</span>
                    </span>
                </label>
            <?php endif; ?>
        </fieldset>

        <div class="confirm">
            <button type="submit" class="btn btn-primary">Confirm &amp; switch to selected dashboard</button>
            <span>You will be taken to the dashboard for the role you pick.</span>
        </div>
    </form>

    <a class="crumb" href="index.php">&larr; Return to user dashboard</a>
</main>

<footer class="footer">
    <div class="footer-inner">
        <span><strong>CropDirect</strong> Role Provisioning</span>
        <span>&copy; <?= date('Y'); ?> CropDirect. All rights reserved.</span>
    </div>
</footer>

</body>
</html>