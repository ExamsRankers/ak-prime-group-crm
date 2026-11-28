<?php
use App\Core\Auth;
Auth::requireRole(['client']);
$pageTitle = 'Client Dashboard';
require __DIR__ . '/../../views/dashboard.php';
