<?php
use App\Core\Auth;
Auth::requireRole(['telecaller','manager','admin','super_admin']);
$pageTitle = 'Telecaller Dashboard';
require __DIR__ . '/../../views/dashboard.php';
