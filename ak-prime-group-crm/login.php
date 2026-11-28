<?php
declare(strict_types=1);
require __DIR__ . '/bootstrap.php';

use App\Core\Auth;
use App\Core\Csrf;

$error = '';
if ($_SERVER['REQUEST_METHOD'] === 'POST') {
    if (!Csrf::verify($_POST['_token'] ?? '')) {
        $error = 'Session token invalid. Please refresh and try again.';
    } else {
        $result = Auth::attempt(trim($_POST['email'] ?? ''), $_POST['password'] ?? '');
        if ($result) {
            header('Location: index.php');
            exit;
        }
        $error = 'Email or password is incorrect, or account is inactive.';
    }
}
?>
<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>AK PRIME GROUP CRM | Login</title><link rel="stylesheet" href="public/assets/css/app.css"></head>
<body class="auth-page"><main class="auth-card"><div class="brand-mark">AK</div><h1>AK PRIME GROUP</h1><p class="muted">Stock Market CRM</p>
<?php if ($error): ?><div class="alert"><?= e($error) ?></div><?php endif; ?>
<form method="post"><input type="hidden" name="_token" value="<?= e(Csrf::token()) ?>"><label>Email</label><input type="email" name="email" required autocomplete="username"><label>Password</label><input type="password" name="password" required autocomplete="current-password"><button class="btn primary full">Sign in</button></form>
<p class="small muted">Initial admin account is created by the installer. Delete or disable install.php after setup.</p></main></body></html>
