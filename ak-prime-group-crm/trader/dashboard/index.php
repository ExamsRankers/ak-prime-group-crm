<?php
use App\Core\Auth;
Auth::requireRole(['trader','admin','super_admin']);
$pageTitle = 'Trader Dashboard';
require __DIR__ . '/../../views/dashboard.php';
