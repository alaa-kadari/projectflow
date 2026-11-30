<?php
declare(strict_types=1);

final class AuthController
{
    public static function register(): array
    {
        $name = Req::str('name', 100);
        $email = strtolower(Req::str('email', 190) ?? '');
        $password = (string) (Req::body()['password'] ?? '');
        $errors = [];
        if (!$name) $errors['name'] = 'Name is required';
        if (!filter_var($email, FILTER_VALIDATE_EMAIL)) $errors['email'] = 'Enter a valid email address';
        if (strlen($password) < 8) $errors['password'] = 'Password must be at least 8 characters';
        if ($errors) throw new HttpError(422, 'Please fix the highlighted fields', $errors);

        if (Db::val('SELECT 1 FROM users WHERE email = ?', [$email])) {
            throw new HttpError(422, 'That email is already registered', ['email' => 'Already registered']);
        }

        // Signing up through an emailed invite proves the address is theirs, so skip verification.
        $invited = InvitationController::tokenMatchesEmail((string) (Req::body()['invite_token'] ?? ''), $email);

        $uid = Db::tx(function () use ($name, $email, $password, $invited) {
            $uid = Db::insert(
                'INSERT INTO users (name, email, password_hash, email_verified_at) VALUES (?,?,?,?)',
                [$name, $email, password_hash($password, PASSWORD_DEFAULT), $invited ? date('Y-m-d H:i:s') : null]
            );
            $first = explode(' ', $name)[0];
            $ws = Db::insert('INSERT INTO workspaces (name, owner_id) VALUES (?,?)', ["$first's Workspace", $uid]);
            Db::run("INSERT INTO memberships (user_id, workspace_id, role) VALUES (?,?,'admin')", [$uid, $ws]);
            return $uid;
        });

        Auth::login($uid);
        if (!$invited) AccountController::sendVerification($uid, $name, $email);
        return ['user' => Auth::user()];
    }

    public static function login(): array
    {
        $email = strtolower(Req::str('email') ?? '');
        $password = (string) (Req::body()['password'] ?? '');
        $u = Db::one('SELECT id, password_hash FROM users WHERE email = ?', [$email]);
        if (!$u || !password_verify($password, $u['password_hash'])) {
            throw new HttpError(401, 'Incorrect email or password');
        }
        Auth::login((int) $u['id']);
        return ['user' => Auth::user()];
    }

    public static function logout(): array
    {
        Auth::logout();
        return ['ok' => true];
    }

    public static function me(): array
    {
        return ['user' => Auth::user()];
    }
}

final class WorkspaceController
{
    public static function mine(): array
    {
        return ['workspaces' => Db::all(
            'SELECT w.id, w.name, m.role FROM workspaces w JOIN memberships m ON m.workspace_id = w.id
             WHERE m.user_id = ? ORDER BY w.id',
            [Auth::id()]
        )];
    }

    public static function create(): array
    {
        $name = Req::str('name', 120);
        if (!$name) throw new HttpError(422, 'Workspace name is required', ['name' => 'Required']);
        $id = Db::tx(function () use ($name) {
            $id = Db::insert('INSERT INTO workspaces (name, owner_id) VALUES (?,?)', [$name, Auth::id()]);
            Db::run("INSERT INTO memberships (user_id, workspace_id, role) VALUES (?,?,'admin')", [Auth::id(), $id]);
            return $id;
        });
        return ['workspace' => ['id' => $id, 'name' => $name, 'role' => 'admin']];
    }

    public static function rename(array $p): array
    {
        Auth::requireRole($p['wid'], ['admin']);
        $name = Req::str('name', 120);
        if (!$name) throw new HttpError(422, 'Workspace name is required', ['name' => 'Required']);
        Db::run('UPDATE workspaces SET name = ? WHERE id = ?', [$name, $p['wid']]);
        return ['ok' => true];
    }

    public static function members(array $p): array
    {
        Auth::role($p['wid']);
        return ['members' => Db::all(
            'SELECT u.id, u.name, u.email, m.role, m.joined_at,
                    (SELECT COUNT(*) FROM tasks t JOIN projects pr ON pr.id = t.project_id
                      WHERE t.assignee_id = u.id AND pr.workspace_id = m.workspace_id AND t.status <> \'done\') AS open_tasks
             FROM memberships m JOIN users u ON u.id = m.user_id
             WHERE m.workspace_id = ? ORDER BY FIELD(m.role,\'admin\',\'manager\',\'member\'), u.name',
            [$p['wid']]
        )];
    }

    public static function addMember(array $p): array
    {
        Auth::requireRole($p['wid'], ['admin']);
        $email = strtolower(Req::str('email') ?? '');
        $role = Util::enum(Req::str('role') ?? 'member', Auth::ROLES, 'role');
        $u = Db::one('SELECT id, name FROM users WHERE email = ?', [$email]);
        if (!$u) {
            throw new HttpError(404, 'No ProjectFlow account uses that email. Ask them to register first.', ['email' => 'User not found']);
        }
        if (Util::isMember($p['wid'], (int) $u['id'])) {
            throw new HttpError(422, 'That person is already in this workspace', ['email' => 'Already a member']);
        }
        Db::run('INSERT INTO memberships (user_id, workspace_id, role) VALUES (?,?,?)', [$u['id'], $p['wid'], $role]);
        Util::log($p['wid'], "added {$u['name']} to the workspace as $role");
        return ['ok' => true];
    }

    public static function setRole(array $p): array
    {
        Auth::requireRole($p['wid'], ['admin']);
        $role = Util::enum(Req::str('role'), Auth::ROLES, 'role');
        if (!$role) throw new HttpError(422, 'Role is required', ['role' => 'Required']);
        self::guardLastAdmin($p['wid'], $p['uid'], $role);
        $n = Db::run('UPDATE memberships SET role = ? WHERE workspace_id = ? AND user_id = ?', [$role, $p['wid'], $p['uid']]);
        if (!$n && !Util::isMember($p['wid'], $p['uid'])) throw new HttpError(404, 'Member not found');
        return ['ok' => true];
    }

    public static function removeMember(array $p): array
    {
        $role = Auth::role($p['wid']);
        // Admins can remove anyone; members may remove themselves (leave).
        if ($role !== 'admin' && $p['uid'] !== Auth::id()) throw new HttpError(403, 'You do not have permission to do that');
        self::guardLastAdmin($p['wid'], $p['uid'], null);
        Db::tx(function () use ($p) {
            Db::run(
                'UPDATE tasks SET assignee_id = NULL WHERE assignee_id = ? AND project_id IN (SELECT id FROM projects WHERE workspace_id = ?)',
                [$p['uid'], $p['wid']]
            );
            Db::run('DELETE FROM memberships WHERE workspace_id = ? AND user_id = ?', [$p['wid'], $p['uid']]);
        });
        return ['ok' => true];
    }

    private static function guardLastAdmin(int $wid, int $uid, ?string $newRole): void
    {
        $isAdmin = Db::val("SELECT 1 FROM memberships WHERE workspace_id = ? AND user_id = ? AND role = 'admin'", [$wid, $uid]);
        if (!$isAdmin || $newRole === 'admin') return;
        $admins = (int) Db::val("SELECT COUNT(*) FROM memberships WHERE workspace_id = ? AND role = 'admin'", [$wid]);
        if ($admins <= 1) throw new HttpError(422, 'A workspace needs at least one admin');
    }

    public static function activity(array $p): array
    {
        Auth::role($p['wid']);
        return ['activity' => Db::all(
            'SELECT a.id, a.action, a.project_id, a.task_id, a.created_at, u.name AS user_name
             FROM activity_logs a LEFT JOIN users u ON u.id = a.user_id
             WHERE a.workspace_id = ? ORDER BY a.id DESC LIMIT 20',
            [$p['wid']]
        )];
    }
}
