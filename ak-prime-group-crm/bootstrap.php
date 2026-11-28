<?php
declare(strict_types=1);

require __DIR__ . '/vendor/autoload.php';
require __DIR__ . '/app/Core/Helpers.php';

use App\Core\Database;
use App\Core\Session;

Session::start();
Database::connect();
