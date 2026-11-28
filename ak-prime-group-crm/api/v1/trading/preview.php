<?php
declare(strict_types=1);
require dirname(__DIR__,3) . '/bootstrap.php';
\App\Core\Auth::requireRole(['trader','admin','super_admin']);
header('Content-Type: application/json');
echo json_encode(['ok'=>false,'mode'=>'preview_only','message'=>'Broker integration and client authorization are not configured. No order was placed.']);
