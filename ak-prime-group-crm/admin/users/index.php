<?php
declare(strict_types=1);
require dirname(__DIR__,2) . '/../bootstrap.php';
use App\Core\Auth;
use App\Core\Database;
use App\Core\Csrf;
Auth::requireRole(['super_admin','admin']);
$pdo = Database::connection(); $error=''; $success='';
if ($_SERVER['REQUEST_METHOD']==='POST') {
    if (!Csrf::verify($_POST['_token'] ?? '')) $error='Invalid session token.';
    else {
        $name=trim($_POST['name']??''); $email=trim($_POST['email']??''); $role=$_POST['role']??'telecaller'; $password=$_POST['password']??'';
        $allowed=['admin','manager','telecaller','trader','client'];
        if ($name==='' || !filter_var($email,FILTER_VALIDATE_EMAIL) || !in_array($role,$allowed,true) || strlen($password)<12) $error='Please enter valid details. Password must be at least 12 characters.';
        else {
            try { $st=$pdo->prepare("INSERT INTO users(name,email,password_hash,role,status,created_at) VALUES(?,?,?,?,?,NOW())"); $st->execute([$name,$email,password_hash($password,PASSWORD_DEFAULT),$role,'active']); $success='User created successfully.'; }
            catch(Throwable $e){ $error='Could not create user. Email may already exist.'; }
        }
    }
}
$users=$pdo->query("SELECT id,name,email,role,status,created_at FROM users ORDER BY id DESC LIMIT 100")->fetchAll();
?><!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>User Management</title><link rel="stylesheet" href="../../public/assets/css/app.css"></head><body><header class="topbar"><strong>AK PRIME GROUP</strong><a href="../../index.php">Dashboard</a><a href="../../logout.php">Logout</a></header><main class="container"><h1>User Management</h1><?php if($error):?><div class="alert"><?=e($error)?></div><?php endif;?><?php if($success):?><div class="success"><?=e($success)?></div><?php endif;?>
<div class="panel"><h3>Create User</h3><form method="post" class="form-grid"><input type="hidden" name="_token" value="<?=e(Csrf::token())?>"><label>Name<input name="name" required></label><label>Email<input type="email" name="email" required></label><label>Role<select name="role"><option value="manager">Manager</option><option value="telecaller">Telecaller</option><option value="trader">Trader</option><option value="client">Client</option><option value="admin">Admin</option></select></label><label>Temporary password<input type="password" name="password" minlength="12" required></label><button class="btn primary">Create user</button></form></div>
<div class="panel"><h3>Users</h3><div class="table-wrap"><table><thead><tr><th>ID</th><th>Name</th><th>Email</th><th>Role</th><th>Status</th></tr></thead><tbody><?php foreach($users as $u):?><tr><td><?=e((string)$u['id'])?></td><td><?=e($u['name'])?></td><td><?=e($u['email'])?></td><td><?=e($u['role'])?></td><td><?=e($u['status'])?></td></tr><?php endforeach;?></tbody></table></div></div></main></body></html>
