<?php
require_once __DIR__ . '/../init.php';

$user = require_login('../');

/* ------------------------------------------------------------------
 * Helpers (prefixed so they can never collide with init.php helpers)
 * ------------------------------------------------------------------ */
function rs_e($v): string {
    return htmlspecialchars((string)$v, ENT_QUOTES, 'UTF-8');
}

const RS_ROLE_TITLES = [
    'buyer'   => 'Bidder (Buyer)',
    'manager' => 'Seller / Operator (Farm Manager)',
    'admin'   => 'Administrator',
];
const RS_ROLE_HOME = [
    'buyer'   => '../buyer/index.php',
    'manager' => '../manager/index.php',
    'admin'   => '../admin/index.php',
];

/* ------------------------------------------------------------------
 * POST: update role (logic unchanged)
 * ------------------------------------------------------------------ */
if (($_SERVER['REQUEST_METHOD'] ?? 'GET') === 'POST' && ($_POST['action'] ?? '') === 'update_role') {
    $newRole = trim((string)($_POST['role'] ?? ''));

    $allowedRoles = ['buyer', 'manager'];
    if ($user->role === 'admin') {
        $allowedRoles[] = 'admin';
    }

    if (!in_array($newRole, $allowedRoles, true)) {
        set_flash('error', 'Invalid role selected.');
    } else {
        $user->role = $newRole;
        $user->save();
        $_SESSION['user_role'] = $newRole;

        set_flash('success', 'Your role has been updated to ' . RS_ROLE_TITLES[$newRole] . '. Welcome to your dedicated dashboard!');
        header('Location: ' . RS_ROLE_HOME[$newRole]);
        exit;
    }
}

$currentRole = (string)($user->role ?? '');

$icons = [
    'leaf'   => '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M11 20A7 7 0 0 1 9.8 6.1C15.5 5 17 4.5 19 2c1 2 2 4.2 2 8 0 5.5-4.8 10-10 10Z"/><path d="M2 21c0-3 1.9-5.5 6-7"/></svg>',
    'bid'    => '<svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>',
    'shield' => '<svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3 4 6v6c0 4.5 3.4 8 8 9 4.6-1 8-4.5 8-9V6l-8-3Z"/><path d="m9 12 2 2 4-4"/></svg>',
    'check'  => '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5 12 5 5 9-10"/></svg>',
];
?>
<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>CropDirect - Role Selection</title>
    <link rel="preconnect" href="https://fonts.googleapis.com">
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
    <link href="https://fonts.googleapis.com/css2?family=Bricolage+Grotesque:wght@600;700;800&family=DM+Sans:wght@400;500;700&display=swap" rel="stylesheet">
    <style>
        /* Same top action bar used on my_listings.php / payment.php / receipt.php */
        .page-navigation-bar {
            display: flex;
            gap: 10px;
            align-items: center;
            flex-wrap: wrap;
            margin-bottom: 24px;
        }

        /* Everything below is scoped to .rs and uses an rs- prefix, so it
           cannot clash with the global stylesheet that render_nav() loads. */
        .rs {
            --ivory: #FFF4E0;
            --frozen: #CFEFE9;
            --amber: #FFB627;
            --tangerine: #FF7A3D;
            --pink: #F25C78;
            --verdigris: #1B998B;
            --teal: #0B3C49;
            --jet: #1E2A2E;
            --jet-70: rgba(30, 42, 46, .7);
            --line: rgba(11, 60, 73, .14);
            --radius: 16px;
            --shadow: 0 1px 2px rgba(11, 60, 73, .08), 0 8px 24px -12px rgba(11, 60, 73, .25);
            --font-head: "Bricolage Grotesque", "Segoe UI", system-ui, sans-serif;
            --font-body: "DM Sans", "Segoe UI", system-ui, -apple-system, sans-serif;
            font-family: var(--font-body);
            color: var(--jet);
            min-width: 0;
        }
        .rs *, .rs *::before, .rs *::after { box-sizing: border-box; }
        .rs h2 { font-family: var(--font-head); color: var(--teal); line-height: 1.15; margin: 0; }
        .rs :focus-visible { outline: 3px solid var(--teal); outline-offset: 2px; border-radius: 6px; }

        /* Current role chip */
        .rs-current {
            display: inline-flex; align-items: center; gap: .5rem;
            margin-bottom: 1.25rem; padding: .4rem .9rem;
            border-radius: 999px; background: var(--frozen);
            font-size: .88rem; font-weight: 500;
        }
        .rs-current strong { color: var(--teal); letter-spacing: .04em; }
        .rs-current::before { content: ""; width: 8px; height: 8px; border-radius: 50%; background: var(--verdigris); }

        /* Buttons */
        .rs-btn {
            display: inline-flex; align-items: center; justify-content: center; gap: .5rem;
            min-height: 48px; padding: .7rem 1.4rem; border: 0; border-radius: 12px;
            font: 700 1rem/1 var(--font-body); text-decoration: none; cursor: pointer;
            transition: background .15s, transform .1s;
        }
        .rs-btn:active { transform: translateY(1px); }
        .rs-btn-primary { background: var(--amber); color: var(--teal); box-shadow: 0 4px 0 rgba(11, 60, 73, .18); }
        @media (hover: hover) { .rs-btn-primary:hover { background: var(--tangerine); color: var(--jet); } }

        /* Role cards */
        .rs-roles { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 260px), 1fr)); gap: 1.25rem; border: 0; padding: 0; margin: 0; min-width: 0; }
        .rs-roles legend { padding: 0; margin-bottom: 1rem; font: 700 1.5rem var(--font-head); color: var(--teal); }

        .rs-role { position: relative; display: block; cursor: pointer; min-width: 0; }
        .rs-role input { position: absolute; opacity: 0; inset: 0; width: 100%; height: 100%; margin: 0; cursor: pointer; }
        .rs-role-body {
            height: 100%; display: flex; flex-direction: column; gap: 1rem; padding: 1.4rem;
            background: var(--frozen); border-radius: var(--radius);
            border: 3px solid transparent; border-top: 6px solid var(--verdigris);
            box-shadow: var(--shadow);
            transition: border-color .15s, transform .15s, background .15s;
        }
        .rs-role.seller .rs-role-body { border-top-color: var(--amber); }
        .rs-role.admin .rs-role-body { border-top-color: var(--teal); }
        @media (hover: hover) {
            .rs-role:hover .rs-role-body { transform: translateY(-2px); border-color: var(--tangerine); border-top-color: var(--tangerine); }
        }
        .rs-role input:focus-visible + .rs-role-body { outline: 3px solid var(--teal); outline-offset: 3px; }
        .rs-role input:checked + .rs-role-body { border-color: var(--teal); border-top-color: var(--teal); background: #fff; }

        .rs-role-top { display: flex; justify-content: space-between; align-items: flex-start; gap: .75rem; }
        .rs-role-icon { width: 52px; height: 52px; display: grid; place-items: center; border-radius: 14px; background: var(--ivory); color: var(--verdigris); }
        .rs-role-tick {
            width: 28px; height: 28px; display: grid; place-items: center; border-radius: 50%;
            border: 2px solid rgba(11, 60, 73, .25); color: transparent;
            transition: background .15s, color .15s, border-color .15s;
        }
        .rs-role input:checked + .rs-role-body .rs-role-tick { background: var(--verdigris); border-color: var(--verdigris); color: #fff; }
        .rs-role-body h2 { font-size: 1.35rem; overflow-wrap: anywhere; }
        .rs-role-body p { margin: 0; color: var(--jet-70); font-size: .95rem; }

        .rs-tag { align-self: flex-start; display: inline-block; padding: .2rem .6rem; border-radius: 8px; background: var(--pink); color: var(--jet); font-size: .78rem; font-weight: 700; }
        .rs-tag.on { background: var(--verdigris); }

        .rs-warn {
            margin-top: 1.25rem; padding: .85rem 1rem; border-radius: 12px;
            background: var(--frozen); border-left: 6px solid var(--tangerine);
            font-size: .92rem; max-width: 70ch;
        }

        .rs-confirm { display: flex; align-items: center; gap: 1rem; flex-wrap: wrap; margin-top: 1.75rem; }
        .rs-confirm span { font-size: .88rem; color: var(--jet-70); }

        /* Responsive */
        @media (max-width: 640px) {
            .rs-confirm, .rs-confirm .rs-btn { width: 100%; }
        }
        @media (prefers-reduced-motion: reduce) {
            .rs * { transition: none !important; }
            .rs-role:hover .rs-role-body { transform: none; }
        }
    </style>
</head>
<body>
    <?php render_nav('../'); ?>

    <div class="dashboard-header">
        <h1>Choose your platform role</h1>
        <p class="subtitle">Select whether you want to participate as a produce buyer (bidder) or as a farm producer (seller / operator). You can switch at any time.</p>
    </div>

    <!-- Navigation Bar (same pattern as my_listings.php) -->
    <div class="page-navigation-bar">
        <a href="index.php" class="btn-sm secondary">&larr; Return to User Dashboard</a>
    </div>

    <div class="rs">
        <span class="rs-current">Current role: <strong><?= rs_e(strtoupper($currentRole ?: 'USER')); ?></strong></span>

        <form method="POST" action="role_select.php">
            <input type="hidden" name="action" value="update_role">

            <fieldset class="rs-roles">
                <legend>Select operational role</legend>

                <label class="rs-role buyer">
                    <input type="radio" name="role" value="buyer" required <?= $currentRole === 'buyer' ? 'checked' : ''; ?>>
                    <span class="rs-role-body">
                        <span class="rs-role-top">
                            <span class="rs-role-icon"><?= $icons['bid']; ?></span>
                            <span class="rs-role-tick"><?= $icons['check']; ?></span>
                        </span>
                        <h2>Bidder (Buyer)</h2>
                        <p>Browse live marketplace listings, place private bids, negotiate contracts, and inspect deliveries upon arrival.</p>
                        <?php if ($currentRole === 'buyer'): ?><span class="rs-tag on">Current role</span><?php endif; ?>
                    </span>
                </label>

                <label class="rs-role seller">
                    <input type="radio" name="role" value="manager" required <?= $currentRole === 'manager' ? 'checked' : ''; ?>>
                    <span class="rs-role-body">
                        <span class="rs-role-top">
                            <span class="rs-role-icon"><?= $icons['leaf']; ?></span>
                            <span class="rs-role-tick"><?= $icons['check']; ?></span>
                        </span>
                        <h2>Seller / Operator (Farm Manager)</h2>
                        <p>Record production expenses (Puhunan), categorize harvest into stock lots, publish listings, evaluate buyer offers with true net profit comparison, and manage stockpile inventory.</p>
                        <?php if ($currentRole === 'manager'): ?><span class="rs-tag on">Current role</span><?php endif; ?>
                    </span>
                </label>

                <?php if ($currentRole === 'admin'): ?>
                    <label class="rs-role admin">
                        <input type="radio" name="role" value="admin" required checked>
                        <span class="rs-role-body">
                            <span class="rs-role-top">
                                <span class="rs-role-icon"><?= $icons['shield']; ?></span>
                                <span class="rs-role-tick"><?= $icons['check']; ?></span>
                            </span>
                            <h2>Administrator</h2>
                            <p>Platform statistics, document review, and system auditing.</p>
                            <span class="rs-tag on">Current role</span>
                        </span>
                    </label>
                <?php endif; ?>
            </fieldset>

            <?php if ($currentRole === 'admin'): ?>
                <p class="rs-warn"><strong>Heads up:</strong> switching away from Administrator removes your admin access, and the Administrator option will no longer appear here.</p>
            <?php endif; ?>

            <div class="rs-confirm">
                <button type="submit" class="rs-btn rs-btn-primary">Confirm &amp; switch to selected dashboard</button>
                <span>You will be taken to the dashboard for the role you pick.</span>
            </div>
        </form>
    </div>

    <footer class="site-footer">
        <p><small>&copy; <?= date('Y'); ?> CropDirect Role Provisioning</small></p>
    </footer>
    </main></div>
</body>
</html>