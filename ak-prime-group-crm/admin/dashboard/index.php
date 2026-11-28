<?php
use App\Core\Auth;
Auth::requireRole(['super_admin','admin']);
$pageTitle = 'Admin Dashboard';
require __DIR__ . '/../../views/dashboard.php';
