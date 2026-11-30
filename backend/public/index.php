<?php
declare(strict_types=1);

// ProjectFlow REST API front controller.
// Dev:  php -S localhost:8000 -t backend/public backend/public/index.php

require __DIR__ . '/../src/core.php';
require __DIR__ . '/../src/Mailer.php';
foreach (glob(__DIR__ . '/../src/Controllers/*.php') as $f) require $f;

set_exception_handler(function (Throwable $e) {
    if ($e instanceof HttpError) {
        Res::json(['error' => $e->getMessage(), 'errors' => (object) $e->errors], $e->status);
    }
    error_log((string) $e);
    Res::json(['error' => 'Something went wrong on the server'], 500);
});

// Serve real static files when running under `php -S`.
$path = rtrim(parse_url($_SERVER['REQUEST_URI'] ?? '/', PHP_URL_PATH) ?: '/', '/') ?: '/';
if (PHP_SAPI === 'cli-server' && $path !== '/' && is_file(__DIR__ . $path) && !str_ends_with($path, '.php')) {
    return false;
}

// Optional CORS (only needed when the frontend is on another origin).
$origin = $_SERVER['HTTP_ORIGIN'] ?? '';
if ($origin !== '' && $origin === Config::get('ALLOWED_ORIGIN')) {
    header("Access-Control-Allow-Origin: $origin");
    header('Access-Control-Allow-Credentials: true');
    header('Access-Control-Allow-Headers: Content-Type');
    header('Access-Control-Allow-Methods: GET, POST, PATCH, DELETE, OPTIONS');
    header('Vary: Origin');
}
$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';
if ($method === 'OPTIONS') { http_response_code(204); exit; }

header('X-Content-Type-Options: nosniff');

// Public auth endpoints skip the session check, everything else enforces it per handler.
Auth::start();

// Reject cross-site form posts: mutating requests with a body must be JSON.
if (in_array($method, ['POST', 'PATCH', 'PUT'], true) && ($_SERVER['CONTENT_LENGTH'] ?? '0') !== '0') {
    if (!str_contains($_SERVER['CONTENT_TYPE'] ?? '', 'application/json')) {
        throw new HttpError(415, 'Content-Type must be application/json');
    }
}

$r = new Router();

$r->add('POST', '/api/auth/register', fn() => AuthController::register());
$r->add('POST', '/api/auth/login', fn() => AuthController::login());
$r->add('POST', '/api/auth/logout', fn() => AuthController::logout());
$r->add('GET', '/api/auth/me', fn() => AuthController::me());
$r->add('POST', '/api/auth/forgot', fn() => AccountController::forgot());
$r->add('GET', '/api/auth/reset-check', fn() => AccountController::checkReset());
$r->add('POST', '/api/auth/reset', fn() => AccountController::reset());
$r->add('POST', '/api/auth/verify', fn() => AccountController::verify());
$r->add('POST', '/api/auth/resend-verification', fn() => AccountController::resend());

$r->add('GET', '/api/workspaces', fn() => WorkspaceController::mine());
$r->add('POST', '/api/workspaces', fn() => WorkspaceController::create());
$r->add('PATCH', '/api/workspaces/:wid', fn($p) => WorkspaceController::rename($p));
$r->add('GET', '/api/workspaces/:wid/members', fn($p) => WorkspaceController::members($p));
$r->add('POST', '/api/workspaces/:wid/members', fn($p) => WorkspaceController::addMember($p));
$r->add('PATCH', '/api/workspaces/:wid/members/:uid', fn($p) => WorkspaceController::setRole($p));
$r->add('DELETE', '/api/workspaces/:wid/members/:uid', fn($p) => WorkspaceController::removeMember($p));
$r->add('GET', '/api/workspaces/:wid/invitations', fn($p) => InvitationController::list($p));
$r->add('POST', '/api/workspaces/:wid/invitations', fn($p) => InvitationController::create($p));
$r->add('POST', '/api/workspaces/:wid/invitations/:id/resend', fn($p) => InvitationController::resend($p));
$r->add('DELETE', '/api/workspaces/:wid/invitations/:id', fn($p) => InvitationController::revoke($p));
$r->add('GET', '/api/invitations/preview', fn() => InvitationController::preview());
$r->add('POST', '/api/invitations/accept', fn() => InvitationController::accept());
$r->add('GET', '/api/workspaces/:wid/activity', fn($p) => WorkspaceController::activity($p));
$r->add('GET', '/api/workspaces/:wid/dashboard', fn($p) => DashboardController::show($p));
$r->add('GET', '/api/workspaces/:wid/analytics', fn($p) => AnalyticsController::show($p));

$r->add('GET', '/api/workspaces/:wid/projects', fn($p) => ProjectController::list($p));
$r->add('POST', '/api/workspaces/:wid/projects', fn($p) => ProjectController::create($p));
$r->add('GET', '/api/projects/:id', fn($p) => ProjectController::show($p));
$r->add('PATCH', '/api/projects/:id', fn($p) => ProjectController::update($p));
$r->add('DELETE', '/api/projects/:id', fn($p) => ProjectController::delete($p));

$r->add('GET', '/api/workspaces/:wid/tasks', fn($p) => TaskController::forWorkspace($p));
$r->add('GET', '/api/projects/:id/tasks', fn($p) => TaskController::forProject($p));
$r->add('POST', '/api/projects/:id/tasks', fn($p) => TaskController::create($p));
$r->add('GET', '/api/tasks/:id', fn($p) => TaskController::show($p));
$r->add('PATCH', '/api/tasks/:id', fn($p) => TaskController::update($p));
$r->add('DELETE', '/api/tasks/:id', fn($p) => TaskController::delete($p));
$r->add('POST', '/api/tasks/:id/move', fn($p) => TaskController::move($p));

$r->add('GET', '/api/tasks/:id/comments', fn($p) => CommentController::list($p));
$r->add('POST', '/api/tasks/:id/comments', fn($p) => CommentController::create($p));
$r->add('DELETE', '/api/comments/:id', fn($p) => CommentController::delete($p));

$r->add('GET', '/api/notifications', fn() => NotificationController::list());
$r->add('POST', '/api/notifications/read', fn() => NotificationController::readAll());

// Auth guard: everything except the public auth endpoints requires a session.
$public = ['/api/auth/register', '/api/auth/login', '/api/auth/logout', '/api/auth/forgot', '/api/auth/reset-check', '/api/auth/reset', '/api/auth/verify', '/api/invitations/preview'];
if (!in_array($path, $public, true)) {
    Auth::id();
}

$r->dispatch($method, $path);
