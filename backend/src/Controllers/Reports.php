<?php
declare(strict_types=1);

final class DashboardController
{
    public static function show(array $p): array
    {
        Auth::role($p['wid']);
        $w = $p['wid'];
        $me = Auth::id();

        $totals = Db::one(
            "SELECT COUNT(*) AS total,
                    COALESCE(SUM(t.status = 'done'), 0) AS completed,
                    COALESCE(SUM(t.status IN ('in_progress','review')), 0) AS in_progress,
                    COALESCE(SUM(t.status <> 'done' AND t.due_date < CURDATE()), 0) AS overdue,
                    COALESCE(SUM(t.assignee_id = ? AND t.status <> 'done'), 0) AS my_open
             FROM tasks t JOIN projects p ON p.id = t.project_id
             WHERE p.workspace_id = ? AND p.status = 'active'",
            [$me, $w]
        );
        $projects = (int) Db::val("SELECT COUNT(*) FROM projects WHERE workspace_id = ? AND status = 'active'", [$w]);

        $upcoming = Db::all(
            "SELECT t.id, t.title, t.due_date, t.priority, t.status, t.project_id, p.title AS project_title, p.color AS project_color, a.name AS assignee_name
             FROM tasks t JOIN projects p ON p.id = t.project_id LEFT JOIN users a ON a.id = t.assignee_id
             WHERE p.workspace_id = ? AND p.status = 'active' AND t.status <> 'done' AND t.due_date IS NOT NULL
               AND t.due_date <= DATE_ADD(CURDATE(), INTERVAL 14 DAY)
             ORDER BY t.due_date, FIELD(t.priority,'high','medium','low') LIMIT 6",
            [$w]
        );

        $progress = Db::all(
            "SELECT p.id, p.title, p.color, p.due_date,
                    COUNT(t.id) AS task_count, COALESCE(SUM(t.status = 'done'), 0) AS done_count
             FROM projects p LEFT JOIN tasks t ON t.project_id = p.id
             WHERE p.workspace_id = ? AND p.status = 'active'
             GROUP BY p.id ORDER BY p.created_at DESC, p.id DESC LIMIT 8",
            [$w]
        );

        $activity = Db::all(
            'SELECT a.id, a.action, a.project_id, a.task_id, a.created_at, u.name AS user_name
             FROM activity_logs a LEFT JOIN users u ON u.id = a.user_id
             WHERE a.workspace_id = ? ORDER BY a.id DESC LIMIT 8',
            [$w]
        );

        return [
            'stats' => [
                'projects' => $projects,
                'total_tasks' => (int) $totals['total'],
                'completed' => (int) $totals['completed'],
                'in_progress' => (int) $totals['in_progress'],
                'overdue' => (int) $totals['overdue'],
                'my_open' => (int) $totals['my_open'],
            ],
            'upcoming' => $upcoming,
            'progress' => $progress,
            'activity' => $activity,
        ];
    }
}

final class AnalyticsController
{
    public static function show(array $p): array
    {
        Auth::role($p['wid']);
        $w = $p['wid'];
        $scope = "FROM tasks t JOIN projects p ON p.id = t.project_id WHERE p.workspace_id = ? AND p.status = 'active'";

        $byStatus = Db::all("SELECT t.status, COUNT(*) AS count $scope GROUP BY t.status", [$w]);
        $byPriority = Db::all("SELECT t.priority, COUNT(*) AS count $scope GROUP BY t.priority", [$w]);

        $byAssignee = Db::all(
            "SELECT COALESCE(u.name, 'Unassigned') AS name,
                    SUM(t.status = 'done') AS done, SUM(t.status <> 'done') AS open
             FROM tasks t JOIN projects p ON p.id = t.project_id LEFT JOIN users u ON u.id = t.assignee_id
             WHERE p.workspace_id = ? AND p.status = 'active'
             GROUP BY t.assignee_id, u.name ORDER BY COUNT(*) DESC LIMIT 10",
            [$w]
        );

        $completedRows = Db::all(
            "SELECT DATE(t.completed_at) AS day, COUNT(*) AS count $scope
               AND t.completed_at >= DATE_SUB(CURDATE(), INTERVAL 13 DAY) GROUP BY DATE(t.completed_at)",
            [$w]
        );
        $map = [];
        foreach ($completedRows as $r) $map[$r['day']] = (int) $r['count'];
        $daily = [];
        for ($i = 13; $i >= 0; $i--) {
            $d = date('Y-m-d', strtotime("-$i day"));
            $daily[] = ['day' => $d, 'count' => $map[$d] ?? 0];
        }

        $projects = Db::all(
            "SELECT p.id, p.title, p.color, COUNT(t.id) AS task_count, COALESCE(SUM(t.status = 'done'), 0) AS done_count,
                    COALESCE(SUM(t.status <> 'done' AND t.due_date < CURDATE()), 0) AS overdue
             FROM projects p LEFT JOIN tasks t ON t.project_id = p.id
             WHERE p.workspace_id = ? AND p.status = 'active' GROUP BY p.id ORDER BY p.title",
            [$w]
        );

        return [
            'by_status' => $byStatus,
            'by_priority' => $byPriority,
            'by_assignee' => $byAssignee,
            'completed_daily' => $daily,
            'projects' => $projects,
        ];
    }
}

final class NotificationController
{
    public static function list(): array
    {
        $rows = Db::all(
            'SELECT id, message, task_id, project_id, is_read, created_at FROM notifications WHERE user_id = ? ORDER BY id DESC LIMIT 30',
            [Auth::id()]
        );
        $unread = (int) Db::val('SELECT COUNT(*) FROM notifications WHERE user_id = ? AND is_read = 0', [Auth::id()]);
        return ['notifications' => $rows, 'unread' => $unread];
    }

    public static function readAll(): array
    {
        Db::run('UPDATE notifications SET is_read = 1 WHERE user_id = ?', [Auth::id()]);
        return ['ok' => true];
    }
}
