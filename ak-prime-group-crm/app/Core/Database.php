<?php
declare(strict_types=1);
namespace App\Core;

use PDO;
use PDOException;

final class Database {
    private static ?PDO $pdo = null;
    public static function connect(): void {
        if (self::$pdo) return;
        $env = self::env();
        $dsn = sprintf('mysql:host=%s;port=%s;dbname=%s;charset=%s',
            $env['DB_HOST'] ?? 'localhost', $env['DB_PORT'] ?? '3306',
            $env['DB_DATABASE'] ?? '', $env['DB_CHARSET'] ?? 'utf8mb4');
        self::$pdo = new PDO($dsn, $env['DB_USERNAME'] ?? '', $env['DB_PASSWORD'] ?? '', [
            PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
            PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
            PDO::ATTR_EMULATE_PREPARES => false,
        ]);
    }
    public static function connection(): PDO {
        if (!self::$pdo) self::connect();
        return self::$pdo;
    }
    private static function env(): array {
        $path = dirname(__DIR__, 2) . '/.env';
        $data = [];
        if (is_file($path)) {
            foreach (file($path, FILE_IGNORE_NEW_LINES | FILE_SKIP_EMPTY_LINES) as $line) {
                $line = trim($line);
                if ($line === '' || str_starts_with($line, '#') || !str_contains($line, '=')) continue;
                [$key,$value] = explode('=', $line, 2);
                $data[trim($key)] = trim(trim($value), "\"'");
            }
        }
        return $data;
    }
}
