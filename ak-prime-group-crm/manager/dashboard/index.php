<?php
use App\Core\Auth;
Auth::requireRole(['manager','super_admin','admin']);
$pageTitle = 'Manager Dashboard';
require __DIR__ . '/../../views/dashboard.php';
