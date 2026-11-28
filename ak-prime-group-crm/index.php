<?php
declare(strict_types=1);
require __DIR__ . '/bootstrap.php';

use App\Core\Auth;
use App\Core\Csrf;

Auth::requireLogin();
$user = Auth::user();
$role = $user['role'] ?? 'telecaller';
$dashboard = match ($role) {
    'super_admin', 'admin' => 'admin/dashboard/index.php',
    'manager' => 'manager/dashboard/index.php',
    'trader' => 'trader/dashboard/index.php',
    'client' => 'client/dashboard/index.php',
    default => 'telecaller/dashboard/index.php',
};
require __DIR__ . '/' . $dashboard;
