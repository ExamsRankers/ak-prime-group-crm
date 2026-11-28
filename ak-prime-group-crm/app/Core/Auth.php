<?php
declare(strict_types=1);
namespace App\Core;
final class Auth {
    public static function attempt(string $email, string $password): bool {
        $stmt = Database::connection()->prepare("SELECT id,name,email,password_hash,role,status FROM users WHERE email=? LIMIT 1");
        $stmt->execute([$email]); $user = $stmt->fetch();
        if (!$user || $user['status'] !== 'active' || !password_verify($password, $user['password_hash'])) return false;
        session_regenerate_id(true);
        unset($user['password_hash']);
        $_SESSION['user'] = $user;
        Database::connection()->prepare("UPDATE users SET last_login_at=NOW() WHERE id=?")->execute([$user['id']]);
        return true;
    }
    public static function user(): ?array { return $_SESSION['user'] ?? null; }
    public static function requireLogin(): void {
        if (!self::user()) { header('Location: login.php'); exit; }
    }
    public static function requireRole(array $roles): void {
        self::requireLogin();
        if (!in_array(self::user()['role'] ?? '', $roles, true)) { http_response_code(403); exit('403 Forbidden'); }
    }
    public static function logout(): void { $_SESSION=[]; if (session_status()===PHP_SESSION_ACTIVE) session_destroy(); }
}
