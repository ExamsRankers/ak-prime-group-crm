<?php
declare(strict_types=1);
function e(?string $value): string { return htmlspecialchars($value ?? '', ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8'); }
function app_url(string $path=''): string { return rtrim($_ENV['APP_URL'] ?? '', '/') . '/' . ltrim($path, '/'); }
