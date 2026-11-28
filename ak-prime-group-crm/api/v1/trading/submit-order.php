<?php
declare(strict_types=1);
require dirname(__DIR__,3) . '/bootstrap.php';
\App\Core\Auth::requireRole(['trader','admin','super_admin']);
http_response_code(501);
header('Content-Type: application/json');
echo json_encode(['ok'=>false,'message'=>'Live order execution is disabled in this starter. Configure a supported broker adapter, client-specific authorization, risk checks and compliance review first.']);
