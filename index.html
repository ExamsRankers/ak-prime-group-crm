<?php
declare(strict_types=1);

/*
|--------------------------------------------------------------------------
| AK PRIME GROUP - STOCK MARKET CRM
| Main Application Entry Point
|--------------------------------------------------------------------------
*/

if (session_status() === PHP_SESSION_NONE) {
    $isHttps = (
        isset($_SERVER['HTTPS']) &&
        $_SERVER['HTTPS'] !== 'off'
    );

    session_set_cookie_params([
        'lifetime' => 0,
        'path' => '/',
        'secure' => $isHttps,
        'httponly' => true,
        'samesite' => 'Lax'
    ]);

    session_start();
}

header('X-Content-Type-Options: nosniff');
header('X-Frame-Options: SAMEORIGIN');
header('Referrer-Policy: strict-origin-when-cross-origin');

/*
|--------------------------------------------------------------------------
| AUTHENTICATION
|--------------------------------------------------------------------------
| login.php must save the user in:
| $_SESSION['user'] = [
|   'id' => 1,
|   'name' => 'Admin',
|   'email' => 'admin@example.com',
|   'role' => 'super_admin'
| ];
|--------------------------------------------------------------------------
*/

$user = $_SESSION['user'] ?? null;

// Support alternative session format if used by login.php
if (!is_array($user) && isset($_SESSION['user_id'])) {
    $user = [
        'id' => $_SESSION['user_id'],
        'name' => $_SESSION['name'] ?? 'User',
        'email' => $_SESSION['email'] ?? '',
        'role' => $_SESSION['role'] ?? 'telecaller'
    ];
}

if (!is_array($user) || empty($user['id'])) {
    header('Location: login.php');
    exit;
}

$name = htmlspecialchars(
    (string)($user['name'] ?? 'User'),
    ENT_QUOTES,
    'UTF-8'
);

$email = htmlspecialchars(
    (string)($user['email'] ?? ''),
    ENT_QUOTES,
    'UTF-8'
);

$role = strtolower((string)($user['role'] ?? 'telecaller'));

$allowedRoles = [
    'super_admin',
    'admin',
    'manager',
    'telecaller',
    'trader',
    'client'
];

if (!in_array($role, $allowedRoles, true)) {
    http_response_code(403);
    exit('Access denied. Invalid user role.');
}

/*
|--------------------------------------------------------------------------
| ROLE CONFIGURATION
|--------------------------------------------------------------------------
*/

$roleNames = [
    'super_admin' => 'Super Administrator',
    'admin'       => 'Administrator',
    'manager'     => 'Team Manager',
    'telecaller'  => 'Telecaller',
    'trader'      => 'Trader',
    'client'      => 'Client'
];

$roleName = $roleNames[$role];

/*
|--------------------------------------------------------------------------
| NAVIGATION MENUS
|--------------------------------------------------------------------------
*/

$menus = [

    'super_admin' => [
        'Dashboard' => [
            ['Dashboard', 'dashboard', '▦']
        ],
        'Management' => [
            ['Users Management', 'users', '♙'],
            ['Managers', 'managers', '♟'],
            ['Traders', 'traders', '▣'],
            ['Telecallers', 'telecallers', '☎'],
            ['Roles & Permissions', 'roles-permissions', '⚙']
        ],
        'CRM' => [
            ['Clients', 'clients', '♧'],
            ['Leads', 'leads', '◎'],
            ['Calling Workspace', 'calling', '☎'],
            ['Call Reports', 'call-reports', '▤'],
            ['Follow-ups', 'followups', '◷'],
            ['Campaigns', 'campaigns', '◈']
        ],
        'Stock Market' => [
            ['Market Dashboard', 'market', '⌁'],
            ['Watchlists', 'watchlists', '☆'],
            ['Trading', 'trading', '↗'],
            ['Orders', 'orders', '⇅'],
            ['Positions', 'positions', '▥'],
            ['Portfolios', 'portfolios', '▧'],
            ['Broker Connections', 'broker-connections', '⌘'],
            ['Trade Approvals', 'trade-approvals', '✓'],
            ['Risk Management', 'risk-management', '⚠']
        ],
        'Business' => [
            ['Subscriptions', 'subscriptions', '◉'],
            ['Payments', 'payments', '₹'],
            ['Reports', 'reports', '▤'],
            ['Compliance', 'compliance', '⚖'],
            ['Audit Logs', 'audit-logs', '◷'],
            ['Settings', 'settings', '⚙']
        ]
    ],

    'admin' => [
        'Dashboard' => [
            ['Dashboard', 'dashboard', '▦'],
            ['Users', 'users', '♙'],
            ['Clients', 'clients', '♧'],
            ['Leads', 'leads', '◎'],
            ['Calling', 'calling', '☎'],
            ['Follow-ups', 'followups', '◷'],
            ['Campaigns', 'campaigns', '◈'],
            ['Market Watch', 'market', '⌁'],
            ['Orders', 'orders', '⇅'],
            ['Reports', 'reports', '▤'],
            ['Settings', 'settings', '⚙']
        ]
    ],

    'manager' => [
        'Dashboard' => [
            ['Dashboard', 'dashboard', '▦'],
            ['My Team', 'team', '♟'],
            ['Team Users', 'users', '♙'],
            ['Clients', 'clients', '♧'],
            ['Leads', 'leads', '◎'],
            ['Calling', 'calling', '☎'],
            ['Follow-ups', 'followups', '◷'],
            ['Targets', 'targets', '◎'],
            ['Reports', 'reports', '▤']
        ]
    ],

    'telecaller' => [
        'Workspace' => [
            ['Dashboard', 'dashboard', '▦'],
            ['Calling Workspace', 'calling-workspace', '☎'],
            ['My Clients', 'my-clients', '♧'],
            ['Call Queue', 'call-queue', '☷'],
            ['Call History', 'call-history', '◷'],
            ['Follow-ups', 'followups', '◎'],
            ['My Tasks', 'tasks', '✓'],
            ['My Profile', 'profile', '♙']
        ]
    ],

    'trader' => [
        'Trading Desk' => [
            ['Dashboard', 'dashboard', '▦'],
            ['Market Watch', 'market-watch', '⌁'],
            ['Watchlist', 'watchlist', '☆'],
            ['Order Entry', 'order-entry', '↗'],
            ['Open Orders', 'open-orders', '⇅'],
            ['Order History', 'order-history', '◷'],
            ['Positions', 'positions', '▥'],
            ['Trade Book', 'trade-book', '▤'],
            ['Risk Monitor', 'risk-monitor', '⚠'],
            ['Reports', 'reports', '▧']
        ]
    ],

    'client' => [
        'My Account' => [
            ['Dashboard', 'dashboard', '▦'],
            ['My Profile', 'profile', '♙'],
            ['Broker Connect', 'broker-connect', '⌘'],
            ['Watchlist', 'watchlist', '☆'],
            ['Portfolio', 'portfolio', '▧'],
            ['My Orders', 'orders', '⇅'],
            ['Trade History', 'trade-history', '◷'],
            ['Recommendations', 'recommendations', '◎'],
            ['Consent & Permissions', 'consent', '✓'],
            ['Subscriptions', 'subscriptions', '◉'],
            ['Support', 'support', '☏']
        ]
    ]
];

/*
|--------------------------------------------------------------------------
| CURRENT PAGE
|--------------------------------------------------------------------------
*/

$currentPage = (string)($_GET['page'] ?? 'dashboard');

if (!preg_match('/^[a-z0-9-]+$/', $currentPage)) {
    $currentPage = 'dashboard';
}

$allItems = [];

foreach ($menus[$role] as $group => $items) {
    foreach ($items as $item) {
        $allItems[$item[1]] = $item[0];
    }
}

if (!array_key_exists($currentPage, $allItems)) {
    $currentPage = 'dashboard';
}

$pageTitle = $allItems[$currentPage] ?? 'Dashboard';

/*
|--------------------------------------------------------------------------
| LOGOUT CSRF TOKEN
|--------------------------------------------------------------------------
*/

if (empty($_SESSION['logout_token'])) {
    $_SESSION['logout_token'] = bin2hex(random_bytes(32));
}

$logoutToken = htmlspecialchars(
    $_SESSION['logout_token'],
    ENT_QUOTES,
    'UTF-8'
);

?>
<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">

    <title><?= htmlspecialchars($pageTitle) ?> | AK PRIME GROUP CRM</title>

    <link rel="preconnect" href="https://fonts.googleapis.com">
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>

    <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&display=swap" rel="stylesheet">

    <style>
        :root {
            --primary: #2563eb;
            --primary-dark: #1d4ed8;
            --sidebar: #111827;
            --sidebar-hover: #1f2937;
            --background: #f4f6fb;
            --white: #ffffff;
            --text: #172033;
            --muted: #8a94a6;
            --border: #e8ecf3;
            --green: #16a36a;
            --orange: #f59e0b;
            --red: #ef4444;
        }

        * {
            margin: 0;
            padding: 0;
            box-sizing: border-box;
        }

        body {
            font-family: 'Inter', sans-serif;
            background: var(--background);
            color: var(--text);
        }

        a {
            text-decoration: none;
            color: inherit;
        }

        .app {
            min-height: 100vh;
        }

        /* SIDEBAR */

        .sidebar {
            width: 255px;
            background: var(--sidebar);
            color: #fff;
            position: fixed;
            top: 0;
            bottom: 0;
            left: 0;
            overflow-y: auto;
            z-index: 1000;
            transition: transform .25s ease;
        }

        .brand {
            padding: 25px 20px;
            border-bottom: 1px solid #273244;
            display: flex;
            align-items: center;
            gap: 12px;
        }

        .brand-icon {
            width: 42px;
            height: 42px;
            border-radius: 12px;
            background: var(--primary);
            display: flex;
            align-items: center;
            justify-content: center;
            font-size: 21px;
            font-weight: 800;
        }

        .brand h2 {
            font-size: 15px;
            font-weight: 800;
            letter-spacing: .5px;
        }

        .brand p {
            font-size: 10px;
            color: #9ca3af;
            margin-top: 4px;
        }

        .user-box {
            margin: 18px 14px;
            padding: 14px;
            background: #1f2937;
            border-radius: 12px;
        }

        .user-box strong {
            display: block;
            font-size: 13px;
        }

        .user-box span {
            display: block;
            color: #9ca3af;
            font-size: 11px;
            margin-top: 5px;
        }

        .menu-heading {
            color: #718096;
            font-size: 10px;
            font-weight: 700;
            letter-spacing: 1.2px;
            text-transform: uppercase;
            padding: 17px 20px 8px;
        }

        .menu-link {
            margin: 3px 11px;
            padding: 11px 13px;
            border-radius: 8px;
            display: flex;
            align-items: center;
            gap: 12px;
            color: #cbd5e1;
            font-size: 12px;
            font-weight: 500;
            transition: .2s;
        }

        .menu-link:hover {
            background: var(--sidebar-hover);
            color: #fff;
        }

        .menu-link.active {
            background: var(--primary);
            color: #fff;
        }

        .menu-icon {
            width: 20px;
            text-align: center;
            font-size: 16px;
        }

        .sidebar-bottom {
            padding: 15px;
            margin-top: 20px;
            border-top: 1px solid #273244;
        }

        .logout-link {
            color: #fca5a5;
            display: block;
            padding: 10px;
            font-size: 12px;
        }

        /* MAIN */

        .main {
            margin-left: 255px;
            min-height: 100vh;
        }

        .topbar {
            height: 72px;
            background: var(--white);
            border-bottom: 1px solid var(--border);
            display: flex;
            align-items: center;
            justify-content: space-between;
            padding: 0 28px;
            position: sticky;
            top: 0;
            z-index: 100;
        }

        .topbar h1 {
            font-size: 18px;
            font-weight: 700;
        }

        .top-right {
            display: flex;
            align-items: center;
            gap: 18px;
        }

        .status {
            font-size: 11px;
            color: var(--green);
            background: #e8f8f0;
            padding: 8px 12px;
            border-radius: 20px;
        }

        .profile {
            display: flex;
            align-items: center;
            gap: 10px;
            font-size: 12px;
            font-weight: 600;
        }

        .avatar {
            height: 36px;
            width: 36px;
            border-radius: 50%;
            background: #dbeafe;
            color: var(--primary);
            display: flex;
            justify-content: center;
            align-items: center;
            font-weight: 800;
        }

        .content {
            padding: 28px;
        }

        .welcome {
            margin-bottom: 25px;
        }

        .welcome h2 {
            font-size: 23px;
            margin-bottom: 8px;
        }

        .welcome p {
            color: var(--muted);
            font-size: 13px;
        }

        /* STATS */

        .stats {
            display: grid;
            grid-template-columns: repeat(4, minmax(0, 1fr));
            gap: 18px;
            margin-bottom: 25px;
        }

        .stat-card {
            background: var(--white);
            border: 1px solid var(--border);
            border-radius: 13px;
            padding: 20px;
        }

        .stat-card p {
            font-size: 12px;
            color: var(--muted);
            margin-bottom: 15px;
        }

        .stat-card h3 {
            font-size: 25px;
            font-weight: 800;
        }

        .stat-card small {
            display: block;
            margin-top: 10px;
            font-size: 10px;
            color: var(--muted);
        }

        .stat-icon {
            float: right;
            background: #eff6ff;
            color: var(--primary);
            padding: 9px;
            border-radius: 9px;
        }

        /* PANELS */

        .panel {
            background: var(--white);
            border: 1px solid var(--border);
            border-radius: 13px;
            padding: 22px;
            margin-bottom: 20px;
        }

        .panel-header {
            display: flex;
            justify-content: space-between;
            align-items: center;
            margin-bottom: 18px;
        }

        .panel-header h3 {
            font-size: 14px;
        }

        .panel-header span {
            font-size: 11px;
            color: var(--muted);
        }

        .quick-grid {
            display: grid;
            grid-template-columns: repeat(4, minmax(0, 1fr));
            gap: 13px;
        }

        .quick-card {
            padding: 18px;
            border: 1px solid var(--border);
            border-radius: 11px;
            transition: .2s;
        }

        .quick-card:hover {
            border-color: var(--primary);
            transform: translateY(-2px);
        }

        .quick-card .quick-icon {
            font-size: 23px;
            margin-bottom: 12px;
        }

        .quick-card strong {
            font-size: 12px;
            display: block;
        }

        .quick-card small {
            font-size: 10px;
            color: var(--muted);
            display: block;
            margin-top: 6px;
        }

        .module-message {
            background: #eff6ff;
            border: 1px solid #bfdbfe;
            padding: 18px;
            border-radius: 10px;
            font-size: 13px;
            color: #1e40af;
        }

        .mobile-toggle {
            display: none;
            border: 0;
            background: transparent;
            font-size: 23px;
            cursor: pointer;
        }

        .overlay {
            display: none;
        }

        @media(max-width:1100px) {
            .stats {
                grid-template-columns: repeat(2, 1fr);
            }

            .quick-grid {
                grid-template-columns: repeat(2, 1fr);
            }
        }

        @media(max-width:700px) {
            .sidebar {
                transform: translateX(-100%);
            }

            .sidebar.open {
                transform: translateX(0);
            }

            .main {
                margin-left: 0;
            }

            .mobile-toggle {
                display: block;
            }

            .topbar {
                padding: 0 15px;
                height: 62px;
            }

            .topbar h1 {
                font-size: 15px;
            }

            .top-right {
                gap: 8px;
            }

            .status {
                display: none;
            }

            .content {
                padding: 17px;
            }

            .stats {
                grid-template-columns: 1fr 1fr;
                gap: 10px;
            }

            .stat-card {
                padding: 15px;
            }

            .stat-card h3 {
                font-size: 20px;
            }

            .quick-grid {
                grid-template-columns: 1fr 1fr;
            }

            .profile .profile-info {
                display: none;
            }

            .overlay.show {
                display: block;
                position: fixed;
                inset: 0;
                background: rgba(0,0,0,.45);
                z-index: 900;
            }
        }
    </style>
</head>

<body>

<div class="app">

    <div class="overlay" id="overlay" onclick="toggleSidebar()"></div>

    <!-- SIDEBAR -->

    <aside class="sidebar" id="sidebar">

        <div class="brand">
            <div class="brand-icon">AK</div>
            <div>
                <h2>AK PRIME GROUP</h2>
                <p>STOCK MARKET CRM</p>
            </div>
        </div>

        <div class="user-box">
            <strong><?= $name ?></strong>
            <span><?= htmlspecialchars($roleName) ?></span>
        </div>

        <?php foreach ($menus[$role] as $group => $items): ?>

            <div class="menu-heading">
                <?= htmlspecialchars($group) ?>
            </div>

            <?php foreach ($items as $item): ?>

                <a
                    href="index.php?page=<?= urlencode($item[1]) ?>"
                    class="menu-link <?= $currentPage === $item[1] ? 'active' : '' ?>"
                >
                    <span class="menu-icon">
                        <?= htmlspecialchars($item[2]) ?>
                    </span>

                    <span>
                        <?= htmlspecialchars($item[0]) ?>
                    </span>
                </a>

            <?php endforeach; ?>

        <?php endforeach; ?>

        <div class="sidebar-bottom">

            <a href="logout.php" class="logout-link">
                ↪ &nbsp; Logout
            </a>

        </div>

    </aside>

    <!-- MAIN CONTENT -->

    <main class="main">

        <header class="topbar">

            <div style="display:flex;align-items:center;gap:13px;">

                <button class="mobile-toggle" onclick="toggleSidebar()">
                    ☰
                </button>

                <h1><?= htmlspecialchars($pageTitle) ?></h1>

            </div>

            <div class="top-right">

                <span class="status">
                    ● CRM Online
                </span>

                <div class="profile">

                    <div class="avatar">
                        <?= strtoupper(substr($name, 0, 1)) ?>
                    </div>

                    <div class="profile-info">
                        <div><?= $name ?></div>
                        <small style="color:#8a94a6">
                            <?= htmlspecialchars($roleName) ?>
                        </small>
                    </div>

                </div>

            </div>

        </header>

        <section class="content">

            <?php if ($currentPage === 'dashboard'): ?>

                <div class="welcome">

                    <h2>Welcome back, <?= $name ?> 👋</h2>

                    <p>
                        AK PRIME GROUP CRM में आपका स्वागत है।
                        यहां से आप अपनी टीम और ग्राहकों को मैनेज कर सकते हैं।
                    </p>

                </div>

                <!-- STATISTICS -->

                <div class="stats">

                    <div class="stat-card">
                        <span class="stat-icon">♧</span>
                        <p>Total Clients</p>
                        <h3>--</h3>
                        <small>Database connection required</small>
                    </div>

                    <div class="stat-card">
                        <span class="stat-icon">◎</span>
                        <p>Total Leads</p>
                        <h3>--</h3>
                        <small>Database connection required</small>
                    </div>

                    <div class="stat-card">
                        <span class="stat-icon">☎</span>
                        <p>Total Calls</p>
                        <h3>--</h3>
                        <small>Database connection required</small>
                    </div>

                    <div class="stat-card">
                        <span class="stat-icon">₹</span>
                        <p>Revenue</p>
                        <h3>--</h3>
                        <small>Database connection required</small>
                    </div>

                </div>

                <!-- QUICK ACCESS -->

                <div class="panel">

                    <div class="panel-header">
                        <h3>Quick Access</h3>
                        <span>CRM Modules</span>
                    </div>

                    <div class="quick-grid">

                        <?php
                        $quickItems = [];

                        foreach ($menus[$role] as $items) {
                            foreach ($items as $item) {
                                if ($item[1] !== 'dashboard') {
                                    $quickItems[] = $item;
                                }
                            }
                        }

                        $quickItems = array_slice($quickItems, 0, 8);
                        ?>

                        <?php foreach ($quickItems as $item): ?>

                            <a
                                href="index.php?page=<?= urlencode($item[1]) ?>"
                                class="quick-card"
                            >

                                <div class="quick-icon">
                                    <?= htmlspecialchars($item[2]) ?>
                                </div>

                                <strong>
                                    <?= htmlspecialchars($item[0]) ?>
                                </strong>

                                <small>Open Module →</small>

                            </a>

                        <?php endforeach; ?>

                    </div>

                </div>

                <div class="panel">

                    <div class="panel-header">
                        <h3>Account Information</h3>
                        <span>Logged-in User</span>
                    </div>

                    <p style="font-size:12px;line-height:2.1;color:#667085">
                        <strong>Name:</strong> <?= $name ?><br>
                        <strong>Email:</strong> <?= $email ?: 'Not provided' ?><br>
                        <strong>Role:</strong> <?= htmlspecialchars($roleName) ?><br>
                        <strong>Account ID:</strong>
                        <?= htmlspecialchars((string)$user['id']) ?>
                    </p>

                </div>

            <?php else: ?>

                <div class="welcome">
                    <h2><?= htmlspecialchars($pageTitle) ?></h2>
                    <p>AK PRIME GROUP CRM — <?= htmlspecialchars($roleName) ?></p>
                </div>

                <div class="panel">

                    <div class="panel-header">
                        <h3><?= htmlspecialchars($pageTitle) ?> Module</h3>
                        <span>AK PRIME GROUP</span>
                    </div>

                    <div class="module-message">

                        <strong>Module Navigation Working</strong>

                        <p style="margin-top:9px;line-height:1.7">
                            आप इस module में पहुंच गए हैं।
                            इसका database-connected functionality,
                            forms और reports संबंधित module files और
                            controllers में implement करना बाकी है।
                        </p>

                    </div>

                    <p style="margin-top:20px;font-size:12px;color:#8a94a6">
                        Current Module:
                        <?= htmlspecialchars($currentPage) ?>
                    </p>

                    <a
                        href="index.php"
                        style="display:inline-block;margin-top:15px;background:#2563eb;color:white;padding:11px 17px;border-radius:8px;font-size:12px"
                    >
                        ← Back to Dashboard
                    </a>

                </div>

            <?php endif; ?>

            <footer style="text-align:center;color:#9ca3af;font-size:10px;padding:25px 0">
                © <?= date('Y') ?> AK PRIME GROUP. All Rights Reserved.
                <br><br>
                AK PRIME GROUP CRM
            </footer>

        </section>

    </main>

</div>

<script>
function toggleSidebar() {
    const sidebar = document.getElementById('sidebar');
    const overlay = document.getElementById('overlay');

    sidebar.classList.toggle('open');
    overlay.classList.toggle('show');
}
</script>

</body>
</html>
