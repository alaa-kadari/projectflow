<?php
declare(strict_types=1);

const TASK_STATUSES = ['todo', 'in_progress', 'review', 'done'];
const TASK_PRIORITIES = ['low', 'medium', 'high'];

final class ProjectController
{
    private const SELECT = "SELECT p.*, u.name AS owner_name,
        (SELECT COUNT(*) FROM tasks t WHERE t.project_id = p.id) AS task_count,
        (SELECT COUNT(*) FROM tasks t WHERE t.project_id = p.id AND t.status = 'done') AS done_count
        FROM projects p LEFT JOIN users u ON u.id = p.owner_id";

    public static function list(array $p): array
    {
        Auth::role($p['wid']);
        $status = ($_GET['status'] ?? 'active') === 'archived' ? 'archived' : 'active';
        return ['projects' => Db::all(
            self::SELECT . ' WHERE p.workspace_id = ? AND p.status = ? ORDER BY p.created_at DESC, p.id DESC',
            [$p['wid'], $status]
        )];
    }

    public static function create(array $p): array
    {
        Auth::requireRole($p['wid'], ['admin', 'manager']);
        $title = Req::str('title', 160);
        if (!$title) throw new HttpError(422, 'Project title is required', ['title' => 'Required']);
        $color = Req::str('color') ?? '#6366f1';
        if (!preg_match('/^#[0-9a-fA-F]{6}$/', $color)) $color = '#6366f1';
        $id = Db::insert(
            'INSERT INTO projects (workspace_id, owner_id, title, description, color, due_date) VALUES (?,?,?,?,?,?)',
            [$p['wid'], Auth::id(), $title, Req::str('description'), $color, Util::validDate(Req::str('due_date'))]
        );
        Util::log($p['wid'], "created project \"$title\"", $id);
        return ['project' => Db::one(self::SELECT . ' WHERE p.id = ?', [$id])];
    }

    public static function show(array $p): array
    {
        [$proj] = Util::project($p['id']);
        return ['project' => Db::one(self::SELECT . ' WHERE p.id = ?', [$proj['id']])];
    }

    public static function update(array $p): array
    {
        [$proj] = Util::project($p['id']);
        Auth::requireRole((int) $proj['workspace_id'], ['admin', 'manager']);

        $sets = [];
        $vals = [];
        if (Req::has('title')) {
            $t = Req::str('title', 160);
            if (!$t) throw new HttpError(422, 'Project title is required', ['title' => 'Required']);
            $sets[] = 'title = ?'; $vals[] = $t;
        }
        if (Req::has('description')) { $sets[] = 'description = ?'; $vals[] = Req::str('description'); }
        if (Req::has('due_date')) { $sets[] = 'due_date = ?'; $vals[] = Util::validDate(Req::str('due_date')); }
        if (Req::has('color')) {
            $c = Req::str('color') ?? '';
            if (preg_match('/^#[0-9a-fA-F]{6}$/', $c)) { $sets[] = 'color = ?'; $vals[] = $c; }
        }
        if (Req::has('status')) {
            $s = Util::enum(Req::str('status'), ['active', 'archived'], 'status');
            if ($s) { $sets[] = 'status = ?'; $vals[] = $s; }
        }
        if ($sets) {
            $vals[] = $proj['id'];
            Db::run('UPDATE projects SET ' . implode(', ', $sets) . ' WHERE id = ?', $vals);
            $verb = Req::has('status') ? (Req::str('status') === 'archived' ? 'archived' : 'restored') : 'updated';
            Util::log((int) $proj['workspace_id'], "$verb project \"{$proj['title']}\"", (int) $proj['id']);
        }
        return ['project' => Db::one(self::SELECT . ' WHERE p.id = ?', [$proj['id']])];
    }

    public static function delete(array $p): array
    {
        [$proj] = Util::project($p['id']);
        Auth::requireRole((int) $proj['workspace_id'], ['admin', 'manager']);
        Db::run('DELETE FROM projects WHERE id = ?', [$proj['id']]);
        Util::log((int) $proj['workspace_id'], "deleted project \"{$proj['title']}\"");
        return ['ok' => true];
    }
}

final class TaskController
{
    private const SELECT = "SELECT t.*, p.title AS project_title, p.color AS project_color, p.workspace_id,
        a.name AS assignee_name,
        (SELECT COUNT(*) FROM comments c WHERE c.task_id = t.id) AS comment_count
        FROM tasks t JOIN projects p ON p.id = t.project_id LEFT JOIN users a ON a.id = t.assignee_id";

    private static function fetch(int $id): array
    {
        return Db::one(self::SELECT . ' WHERE t.id = ?', [$id]);
    }

    /** Tasks of one project (Kanban board data). */
    public static function forProject(array $p): array
    {
        Util::project($p['id']);
        return ['tasks' => Db::all(self::SELECT . ' WHERE t.project_id = ? ORDER BY t.position, t.id', [$p['id']])];
    }

    /** Workspace-wide task list with filters (My tasks page). */
    public static function forWorkspace(array $p): array
    {
        Auth::role($p['wid']);
        $where = ['p.workspace_id = ?'];
        $vals = [$p['wid']];
        if (!empty($_GET['mine'])) { $where[] = 't.assignee_id = ?'; $vals[] = Auth::id(); }
        if (!empty($_GET['status']) && in_array($_GET['status'], TASK_STATUSES, true)) { $where[] = 't.status = ?'; $vals[] = $_GET['status']; }
        if (!empty($_GET['priority']) && in_array($_GET['priority'], TASK_PRIORITIES, true)) { $where[] = 't.priority = ?'; $vals[] = $_GET['priority']; }
        if (!empty($_GET['project_id'])) { $where[] = 't.project_id = ?'; $vals[] = (int) $_GET['project_id']; }
        if (!empty($_GET['assignee_id'])) { $where[] = 't.assignee_id = ?'; $vals[] = (int) $_GET['assignee_id']; }
        if (!empty($_GET['q'])) {
            $where[] = 't.title LIKE ?';
            $vals[] = '%' . addcslashes((string) $_GET['q'], '%_\\') . '%';
        }
        $where[] = "p.status = 'active'";
        return ['tasks' => Db::all(
            self::SELECT . ' WHERE ' . implode(' AND ', $where) .
            " ORDER BY t.status = 'done', ISNULL(t.due_date), t.due_date, FIELD(t.priority,'high','medium','low'), t.id LIMIT 500",
            $vals
        )];
    }

    private static function checkAssignee(int $wid, ?int $assignee): void
    {
        if ($assignee !== null && !Util::isMember($wid, $assignee)) {
            throw new HttpError(422, 'Assignee must be a member of this workspace', ['assignee_id' => 'Not a workspace member']);
        }
    }

    private static function assigneeInput(): ?int
    {
        $v = Req::body()['assignee_id'] ?? null;
        return ($v === null || $v === '') ? null : (int) $v;
    }

    public static function create(array $p): array
    {
        [$proj, $role] = Util::project($p['id']);
        $wid = (int) $proj['workspace_id'];
        if (!in_array($role, ['admin', 'manager'], true)) throw new HttpError(403, 'Only managers and admins can create tasks');
        if ($proj['status'] === 'archived') throw new HttpError(422, 'This project is archived');

        $title = Req::str('title', 200);
        if (!$title) throw new HttpError(422, 'Task title is required', ['title' => 'Required']);
        $status = Util::enum(Req::str('status'), TASK_STATUSES, 'status') ?? 'todo';
        $priority = Util::enum(Req::str('priority'), TASK_PRIORITIES, 'priority') ?? 'medium';
        $assignee = self::assigneeInput();
        self::checkAssignee($wid, $assignee);

        $pos = (int) Db::val('SELECT COALESCE(MAX(position), -1) + 1 FROM tasks WHERE project_id = ? AND status = ?', [$proj['id'], $status]);
        $id = Db::insert(
            'INSERT INTO tasks (project_id, assignee_id, creator_id, title, description, status, priority, due_date, position, completed_at)
             VALUES (?,?,?,?,?,?,?,?,?,?)',
            [$proj['id'], $assignee, Auth::id(), $title, Req::str('description'), $status, $priority,
             Util::validDate(Req::str('due_date')), $pos, $status === 'done' ? date('Y-m-d H:i:s') : null]
        );
        Util::log($wid, "created task \"$title\"", (int) $proj['id'], $id);
        Util::notify($assignee, "You were assigned \"$title\"", $id, (int) $proj['id']);
        return ['task' => self::fetch($id)];
    }

    public static function show(array $p): array
    {
        Util::task($p['id']);
        return ['task' => self::fetch($p['id'])];
    }

    public static function update(array $p): array
    {
        [$task, $role] = Util::task($p['id']);
        $wid = (int) $task['workspace_id'];
        $manager = in_array($role, ['admin', 'manager'], true);
        $fields = ['title', 'description', 'priority', 'due_date', 'assignee_id'];

        if (!$manager) {
            foreach ($fields as $f) {
                if (Req::has($f)) throw new HttpError(403, 'Members can only change the status of their own tasks');
            }
            self::assertCanMove($task, $role);
        }

        $sets = [];
        $vals = [];
        if (Req::has('title')) {
            $t = Req::str('title', 200);
            if (!$t) throw new HttpError(422, 'Task title is required', ['title' => 'Required']);
            $sets[] = 'title = ?'; $vals[] = $t;
        }
        if (Req::has('description')) { $sets[] = 'description = ?'; $vals[] = Req::str('description'); }
        if (Req::has('priority')) {
            $pr = Util::enum(Req::str('priority'), TASK_PRIORITIES, 'priority');
            if ($pr) { $sets[] = 'priority = ?'; $vals[] = $pr; }
        }
        if (Req::has('due_date')) { $sets[] = 'due_date = ?'; $vals[] = Util::validDate(Req::str('due_date')); }
        if (Req::has('assignee_id')) {
            $a = self::assigneeInput();
            self::checkAssignee($wid, $a);
            $sets[] = 'assignee_id = ?'; $vals[] = $a;
            if ($a !== ($task['assignee_id'] === null ? null : (int) $task['assignee_id'])) {
                Util::notify($a, "You were assigned \"{$task['title']}\"", (int) $task['id'], (int) $task['project_id']);
            }
        }
        if (Req::has('status')) {
            $s = Util::enum(Req::str('status'), TASK_STATUSES, 'status');
            if ($s && $s !== $task['status']) {
                $sets[] = 'status = ?'; $vals[] = $s;
                $sets[] = 'completed_at = ?'; $vals[] = $s === 'done' ? date('Y-m-d H:i:s') : null;
                $sets[] = 'position = ?';
                $vals[] = (int) Db::val('SELECT COALESCE(MAX(position), -1) + 1 FROM tasks WHERE project_id = ? AND status = ?', [$task['project_id'], $s]);
                Util::log($wid, "moved \"{$task['title']}\" to " . str_replace('_', ' ', $s), (int) $task['project_id'], (int) $task['id']);
            }
        }
        if ($sets) {
            $vals[] = $task['id'];
            Db::run('UPDATE tasks SET ' . implode(', ', $sets) . ' WHERE id = ?', $vals);
        }
        return ['task' => self::fetch($p['id'])];
    }

    /** Drag-and-drop: set status and position within a column. */
    public static function move(array $p): array
    {
        [$task, $role] = Util::task($p['id']);
        self::assertCanMove($task, $role);
        $status = Util::enum(Req::str('status'), TASK_STATUSES, 'status');
        if (!$status) throw new HttpError(422, 'Status is required', ['status' => 'Required']);
        $pos = max(0, (int) (Req::body()['position'] ?? 0));

        Db::tx(function () use ($task, $status, $pos) {
            Db::run(
                'UPDATE tasks SET position = position + 1 WHERE project_id = ? AND status = ? AND position >= ? AND id <> ?',
                [$task['project_id'], $status, $pos, $task['id']]
            );
            $completed = $status === 'done'
                ? ($task['status'] === 'done' ? $task['completed_at'] : date('Y-m-d H:i:s'))
                : null;
            Db::run('UPDATE tasks SET status = ?, position = ?, completed_at = ? WHERE id = ?', [$status, $pos, $completed, $task['id']]);
            // Re-number the destination column so positions stay compact.
            $ids = Db::all('SELECT id FROM tasks WHERE project_id = ? AND status = ? ORDER BY position, id', [$task['project_id'], $status]);
            foreach ($ids as $i => $row) Db::run('UPDATE tasks SET position = ? WHERE id = ?', [$i, $row['id']]);
        });

        if ($status !== $task['status']) {
            Util::log((int) $task['workspace_id'], "moved \"{$task['title']}\" to " . str_replace('_', ' ', $status), (int) $task['project_id'], (int) $task['id']);
            if ((int) $task['creator_id'] !== Auth::id()) {
                Util::notify($task['creator_id'] === null ? null : (int) $task['creator_id'], "\"{$task['title']}\" moved to " . str_replace('_', ' ', $status), (int) $task['id'], (int) $task['project_id']);
            }
        }
        return ['task' => self::fetch($p['id'])];
    }

    private static function assertCanMove(array $task, string $role): void
    {
        if (in_array($role, ['admin', 'manager'], true)) return;
        $mine = $task['assignee_id'] !== null && (int) $task['assignee_id'] === Auth::id();
        if (!$mine && $task['assignee_id'] !== null) {
            throw new HttpError(403, 'You can only update tasks assigned to you');
        }
    }

    public static function delete(array $p): array
    {
        [$task, $role] = Util::task($p['id']);
        if (!in_array($role, ['admin', 'manager'], true)) throw new HttpError(403, 'Only managers and admins can delete tasks');
        Db::run('DELETE FROM tasks WHERE id = ?', [$task['id']]);
        Util::log((int) $task['workspace_id'], "deleted task \"{$task['title']}\"", (int) $task['project_id']);
        return ['ok' => true];
    }
}

final class CommentController
{
    public static function list(array $p): array
    {
        Util::task($p['id']);
        return ['comments' => Db::all(
            'SELECT c.id, c.content, c.created_at, c.author_id, u.name AS author_name
             FROM comments c JOIN users u ON u.id = c.author_id WHERE c.task_id = ? ORDER BY c.id',
            [$p['id']]
        )];
    }

    public static function create(array $p): array
    {
        [$task] = Util::task($p['id']);
        $content = Req::str('content', 2000);
        if (!$content) throw new HttpError(422, 'Comment cannot be empty', ['content' => 'Required']);
        $id = Db::insert('INSERT INTO comments (task_id, author_id, content) VALUES (?,?,?)', [$p['id'], Auth::id(), $content]);
        $me = Auth::user()['name'];
        Util::log((int) $task['workspace_id'], "commented on \"{$task['title']}\"", (int) $task['project_id'], (int) $task['id']);
        Util::notify($task['assignee_id'] === null ? null : (int) $task['assignee_id'], "$me commented on \"{$task['title']}\"", (int) $task['id'], (int) $task['project_id']);
        if ($task['creator_id'] !== $task['assignee_id']) {
            Util::notify($task['creator_id'] === null ? null : (int) $task['creator_id'], "$me commented on \"{$task['title']}\"", (int) $task['id'], (int) $task['project_id']);
        }
        return ['comment' => Db::one(
            'SELECT c.id, c.content, c.created_at, c.author_id, u.name AS author_name
             FROM comments c JOIN users u ON u.id = c.author_id WHERE c.id = ?',
            [$id]
        )];
    }

    public static function delete(array $p): array
    {
        $c = Db::one('SELECT c.*, p.workspace_id FROM comments c JOIN tasks t ON t.id = c.task_id JOIN projects p ON p.id = t.project_id WHERE c.id = ?', [$p['id']]);
        if (!$c) throw new HttpError(404, 'Comment not found');
        $role = Auth::role((int) $c['workspace_id']);
        if ((int) $c['author_id'] !== Auth::id() && $role !== 'admin') throw new HttpError(403, 'You can only delete your own comments');
        Db::run('DELETE FROM comments WHERE id = ?', [$p['id']]);
        return ['ok' => true];
    }
}
