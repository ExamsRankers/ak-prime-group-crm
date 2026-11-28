<?php
declare(strict_types=1);
/**
 * One-time installer. Configure .env first, then visit /install.php.
 * Remove or rename this file immediately after successful installation.
 */
require __DIR__ . '/bootstrap.php';

use App\Core\Database;

$message = '';
$error = '';
if ($_SERVER['REQUEST_METHOD'] === 'POST') {
    try {
        $pdo = Database::connection();
        $schema = file_get_contents(__DIR__ . '/database/schema.sql');
        $pdo->exec($schema);
        $count = (int)$pdo->query("SELECT COUNT(*) FROM users")->fetchColumn();
        if ($count === 0) {
            $stmt = $pdo->prepare("INSERT INTO users (name,email,password_hash,role,status,created_at) VALUES (?,?,?,?,?,NOW())");
            $stmt->execute([
                trim($_POST['name'] ?? 'System Administrator'),
                trim($_POST['email'] ?? ''),
                password_hash($_POST['password'] ?? '', PASSWORD_DEFAULT),
                'super_admin',
                'active'
            ]);
        }
        $message = 'Installation completed. Sign in with the administrator email and password you entered. Delete install.php now.';
    } catch (Throwable $e) {
        $error = 'Installation failed: ' . $e->getMessage();
    }
}
?>
<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>CRM Installer</title><link rel="stylesheet" href="public/assets/css/app.css"></head><body class="auth-page"><main class="auth-card"><h1>CRM Installer</h1>
<?php if ($message): ?><div class="success"><?= e($message) ?></div><?php endif; ?>
<?php if ($error): ?><div class="alert"><?= e($error) ?></div><?php endif; ?>
<form method="post"><label>Administrator name</label><input name="name" required><label>Administrator email</label><input type="email" name="email" required><label>Administrator password (12+ characters)</label><input type="password" name="password" minlength="12" required><button class="btn primary full">Install database</button></form>
<p class="small muted">Before installing, configure database settings in your .env file.</p></main></body></html>
