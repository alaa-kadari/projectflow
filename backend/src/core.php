<?php
declare(strict_types=1);

date_default_timezone_set('UTC');

/** Config, database, HTTP helpers, router and auth helpers for the ProjectFlow API. */

final class HttpError extends Exception
{
    public function __construct(public int $status, string $message, public array $errors = [])
    {
        parent::__construct($message);
    }
}

final class Config
{
    private static ?array $vals = null;

    public static function get(string $key, ?string $default = null): ?string
    {
        if (self::$vals === null) {
            self::$vals = [];
            $file = dirname(__DIR__) . '/.env';
            if (is_file($file)) {
                foreach (file($file, FILE_IGNORE_NEW_LINES | FILE_SKIP_EMPTY_LINES) as $line) {
                    $line = trim($line);
                    if ($line === '' || $line[0] === '#' || !str_contains($line, '=')) continue;
                    [$k, $v] = explode('=', $line, 2);
                    self::$vals[trim($k)] = trim($v, " \t\"'");
                }
            }
        }
        $env = getenv($key);
        return self::$vals[$key] ?? ($env !== false ? $env : $default);
    }
}

final class Db
{
    private static ?PDO $pdo = null;

    public static function pdo(): PDO
    {
        if (self::$pdo === null) {
            $dsn = sprintf(
                'mysql:host=%s;port=%s;dbname=%s;charset=utf8mb4',
                Config::get('DB_HOST', '127.0.0.1'),
                Config::get('DB_PORT', '3306'),
                Config::get('DB_NAME', 'projectflow')
            );
            self::$pdo = new PDO($dsn, Config::get('DB_USER', 'root'), Config::get('DB_PASS', ''), [
                PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
                PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
                PDO::ATTR_EMULATE_PREPARES => false,
                PDO::MYSQL_ATTR_INIT_COMMAND => "SET time_zone = '+00:00'",
            ]);
        }
        return self::$pdo;
    }

    public static function all(string $sql, array $p = []): array
    {
        $s = self::pdo()->prepare($sql);
        $s->execute($p);
        return $s->fetchAll();
    }

    public static function one(string $sql, array $p = []): ?array
    {
        $s = self::pdo()->prepare($sql);
        $s->execute($p);
        $r = $s->fetch();
        return $r === false ? null : $r;
    }

    public static function val(string $sql, array $p = []): mixed
    {
        $s = self::pdo()->prepare($sql);
        $s->execute($p);
        $v = $s->fetchColumn();
        return $v === false ? null : $v;
    }

    public static function run(string $sql, array $p = []): int
    {
        $s = self::pdo()->prepare($sql);
        $s->execute($p);
        return $s->rowCount();
    }

    public static function insert(string $sql, array $p = []): int
    {
        self::run($sql, $p);
        return (int) self::pdo()->lastInsertId();
    }

    public static function tx(callable $fn): mixed
    {
        $pdo = self::pdo();
        $pdo->beginTransaction();
        try {
            $r = $fn();
            $pdo->commit();
            return $r;
        } catch (Throwable $e) {
            if ($pdo->inTransaction()) $pdo->rollBack();
            throw $e;
        }
    }
}

final class Req
{
    private static ?array $body = null;

    public static function body(): array
    {
        if (self::$body === null) {
            $raw = file_get_contents('php://input');
            $data = $raw === '' || $raw === false ? [] : json_decode($raw, true);
            if (!is_array($data)) throw new HttpError(400, 'Invalid JSON body');
            self::$body = $data;
        }
        return self::$body;
    }

    /** Trimmed string input, or null if missing/blank. */
    public static function str(string $key, ?int $max = null): ?string
    {
        $v = self::body()[$key] ?? null;
        if ($v === null) return null;
        $v = trim((string) $v);
        if ($v === '') return null;
        if ($max !== null && mb_strlen($v) > $max) {
            throw new HttpError(422, "$key is too long", [$key => "Maximum $max characters"]);
        }
        return $v;
    }

    public static function has(string $key): bool
    {
        return array_key_exists($key, self::body());
    }
}

final class Res
{
    public static function json(mixed $data, int $status = 200): never
    {
        http_response_code($status);
        header('Content-Type: application/json; charset=utf-8');
        echo json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
        exit;
    }
}

final class Router
{
    private array $routes = [];

    public function add(string $method, string $pattern, callable $handler): void
    {
        $regex = '#^' . preg_replace('#:(\w+)#', '(?P<$1>[^/]+)', $pattern) . '$#';
        $this->routes[] = [$method, $regex, $handler];
    }

    public function dispatch(string $method, string $path): void
    {
        $allowed = false;
        foreach ($this->routes as [$m, $regex, $handler]) {
            if (preg_match($regex, $path, $mt)) {
                if ($m !== $method) { $allowed = true; continue; }
                $params = array_filter($mt, 'is_string', ARRAY_FILTER_USE_KEY);
                $result = $handler(array_map('intval', $params));
                Res::json($result ?? ['ok' => true]);
            }
        }
        throw new HttpError($allowed ? 405 : 404, $allowed ? 'Method not allowed' : 'Not found');
    }
}

final class Auth
{
    public const ROLES = ['admin', 'manager', 'member'];

    public static function start(): void
    {
        session_name('pf_session');
        session_set_cookie_params([
            'lifetime' => 60 * 60 * 24 * 14,
            'path' => '/',
            'httponly' => true,
            'samesite' => 'Lax',
            'secure' => !empty($_SERVER['HTTPS']),
        ]);
        session_start();
    }

    public static function id(): int
    {
        $id = $_SESSION['uid'] ?? null;
        if (!$id) throw new HttpError(401, 'Please sign in');
        return (int) $id;
    }

    public static function user(): array
    {
        $u = Db::one('SELECT id, name, email, (email_verified_at IS NOT NULL) AS email_verified FROM users WHERE id = ?', [self::id()]);
        if (!$u) {
            $_SESSION = [];
            throw new HttpError(401, 'Please sign in');
        }
        $u['email_verified'] = (bool) $u['email_verified'];
        return $u;
    }

    public static function login(int $uid): void
    {
        session_regenerate_id(true);
        $_SESSION['uid'] = $uid;
    }

    public static function logout(): void
    {
        $_SESSION = [];
        if (ini_get('session.use_cookies')) {
            $p = session_get_cookie_params();
            setcookie(session_name(), '', time() - 3600, $p['path'], $p['domain'] ?? '', $p['secure'], $p['httponly']);
        }
        session_destroy();
    }

    /** Returns the caller's role in a workspace, or throws 403. */
    public static function role(int $workspaceId): string
    {
        $role = Db::val('SELECT role FROM memberships WHERE user_id = ? AND workspace_id = ?', [self::id(), $workspaceId]);
        if (!$role) throw new HttpError(403, 'You are not a member of this workspace');
        return $role;
    }

    public static function requireRole(int $workspaceId, array $roles): string
    {
        $role = self::role($workspaceId);
        if (!in_array($role, $roles, true)) throw new HttpError(403, 'You do not have permission to do that');
        return $role;
    }
}

/** Shared helpers used by several controllers. */
final class Util
{
    public static function validDate(?string $d): ?string
    {
        if ($d === null) return null;
        $dt = DateTime::createFromFormat('Y-m-d', $d);
        if (!$dt || $dt->format('Y-m-d') !== $d) {
            throw new HttpError(422, 'Invalid date', ['due_date' => 'Use YYYY-MM-DD']);
        }
        return $d;
    }

    public static function enum(?string $v, array $allowed, string $field): ?string
    {
        if ($v !== null && !in_array($v, $allowed, true)) {
            throw new HttpError(422, "Invalid $field", [$field => 'Must be one of: ' . implode(', ', $allowed)]);
        }
        return $v;
    }

    public static function log(int $ws, string $action, ?int $projectId = null, ?int $taskId = null): void
    {
        Db::run(
            'INSERT INTO activity_logs (workspace_id, user_id, action, project_id, task_id) VALUES (?,?,?,?,?)',
            [$ws, Auth::id(), $action, $projectId, $taskId]
        );
    }

    public static function notify(?int $userId, string $message, ?int $taskId, ?int $projectId): void
    {
        if (!$userId || $userId === Auth::id()) return;
        Db::run(
            'INSERT INTO notifications (user_id, message, task_id, project_id) VALUES (?,?,?,?)',
            [$userId, $message, $taskId, $projectId]
        );
    }

    public static function isMember(int $workspaceId, int $userId): bool
    {
        return (bool) Db::val('SELECT 1 FROM memberships WHERE user_id = ? AND workspace_id = ?', [$userId, $workspaceId]);
    }

    /** Loads a project and verifies the caller belongs to its workspace. Returns [project, role]. */
    public static function project(int $id): array
    {
        $p = Db::one('SELECT * FROM projects WHERE id = ?', [$id]);
        if (!$p) throw new HttpError(404, 'Project not found');
        return [$p, Auth::role((int) $p['workspace_id'])];
    }

    /** Loads a task (with workspace id) and verifies access. Returns [task, role]. */
    public static function task(int $id): array
    {
        $t = Db::one(
            'SELECT t.*, p.workspace_id, p.title AS project_title FROM tasks t JOIN projects p ON p.id = t.project_id WHERE t.id = ?',
            [$id]
        );
        if (!$t) throw new HttpError(404, 'Task not found');
        return [$t, Auth::role((int) $t['workspace_id'])];
    }
}
