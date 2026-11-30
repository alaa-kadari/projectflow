<?php
declare(strict_types=1);

// Demo data:  php backend/scripts/seed.php
// Creates 4 demo users (password: password123) and a sample workspace.

require __DIR__ . '/../src/core.php';

$pdo = Db::pdo();
if ((int) Db::val('SELECT COUNT(*) FROM users WHERE email = ?', ['alex@projectflow.test'])) {
    echo "Demo data already exists. Log in as alex@projectflow.test / password123\n";
    exit(0);
}

$hash = password_hash('password123', PASSWORD_DEFAULT);
$users = [];
foreach ([['Alex Morgan', 'alex@projectflow.test'], ['Priya Shah', 'priya@projectflow.test'],
          ['Sam Okafor', 'sam@projectflow.test'], ['Lena Fischer', 'lena@projectflow.test']] as [$n, $e]) {
    $users[$n] = Db::insert('INSERT INTO users (name, email, password_hash, email_verified_at) VALUES (?,?,?,NOW())', [$n, $e, $hash]);
}
$alex = $users['Alex Morgan'];
$ws = Db::insert('INSERT INTO workspaces (name, owner_id) VALUES (?,?)', ['Demo Team', $alex]);
$roles = ['Alex Morgan' => 'admin', 'Priya Shah' => 'manager', 'Sam Okafor' => 'member', 'Lena Fischer' => 'member'];
foreach ($roles as $n => $r) Db::run('INSERT INTO memberships (user_id, workspace_id, role) VALUES (?,?,?)', [$users[$n], $ws, $r]);

$d = fn(int $days) => date('Y-m-d', strtotime(($days >= 0 ? '+' : '') . "$days day"));

$projects = [
    ['Website Redesign', 'Refresh the marketing site with a new landing page and navigation.', '#6366f1', 21, [
        ['Prepare project brief', 'done', 'medium', 'Priya Shah', -6],
        ['Design landing page', 'todo', 'high', 'Lena Fischer', 4],
        ['Build dashboard', 'in_progress', 'high', 'Sam Okafor', 7],
        ['Connect API', 'in_progress', 'medium', 'Sam Okafor', 9],
        ['Check task filters', 'review', 'low', 'Lena Fischer', 3],
        ['Create database', 'done', 'high', 'Alex Morgan', -3],
    ]],
    ['Mobile App Launch', 'Ship v1 of the companion mobile app.', '#10b981', 45, [
        ['Write release notes', 'todo', 'low', 'Priya Shah', 30],
        ['App store screenshots', 'todo', 'medium', 'Lena Fischer', -1],
        ['Beta feedback triage', 'in_progress', 'high', 'Sam Okafor', 5],
        ['Push notification QA', 'review', 'medium', 'Priya Shah', 6],
        ['Set up crash reporting', 'done', 'medium', 'Sam Okafor', -8],
    ]],
    ['Q1 Marketing Plan', 'Plan campaigns and budget for next quarter.', '#f59e0b', 30, [
        ['Audience research', 'done', 'medium', 'Priya Shah', -10],
        ['Draft campaign calendar', 'in_progress', 'medium', 'Alex Morgan', 8],
        ['Budget approval', 'todo', 'high', 'Alex Morgan', 12],
    ]],
];

foreach ($projects as [$title, $desc, $color, $due, $tasks]) {
    $pid = Db::insert(
        'INSERT INTO projects (workspace_id, owner_id, title, description, color, due_date) VALUES (?,?,?,?,?,?)',
        [$ws, $users['Priya Shah'], $title, $desc, $color, $d($due)]
    );
    Db::run('INSERT INTO activity_logs (workspace_id, user_id, action, project_id) VALUES (?,?,?,?)', [$ws, $users['Priya Shah'], "created project \"$title\"", $pid]);
    $pos = [];
    foreach ($tasks as [$t, $status, $prio, $who, $dueIn]) {
        $pos[$status] = ($pos[$status] ?? -1) + 1;
        $tid = Db::insert(
            'INSERT INTO tasks (project_id, assignee_id, creator_id, title, status, priority, due_date, position, completed_at) VALUES (?,?,?,?,?,?,?,?,?)',
            [$pid, $users[$who], $users['Priya Shah'], $t, $status, $prio, $d($dueIn), $pos[$status],
             $status === 'done' ? date('Y-m-d H:i:s', strtotime('-' . random_int(0, 9) . ' day')) : null]
        );
        if ($status === 'in_progress') {
            Db::run('INSERT INTO comments (task_id, author_id, content) VALUES (?,?,?)', [$tid, $users['Priya Shah'], 'Looking good so far. Shout if you are blocked on anything.']);
        }
    }
}
echo "Seeded. Log in as alex@projectflow.test (admin), priya@projectflow.test (manager) or sam@projectflow.test (member). Password: password123\n";
