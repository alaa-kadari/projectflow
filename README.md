# ProjectFlow

A full-stack project management app: **React + Vite + Tailwind** frontend, **PHP** REST API, **MySQL** database.

Features: registration/login with sessions, workspaces with roles (admin / manager / member), projects (create, edit, archive, delete),
tasks (priority, status, assignee, due date), a drag-and-drop **Kanban board**, comments, notifications, an activity feed,
a dashboard, analytics charts, team management, **invite teammates by email**, **password reset and email verification**, and a responsive layout.

<p align="center"><img src="docs/screenshots/01-dashboard.png" alt="ProjectFlow dashboard" width="900"></p>

## Screenshots

### Kanban board
Drag tasks between *To do*, *In progress*, *Review* and *Done*. The card moves instantly and is saved on the server; if the server refuses (for example a member moving someone else's task) it snaps back.

![Kanban board](docs/screenshots/02-kanban-board.png)

### Task details and comments
Status, priority, assignee, due date and a comment thread for each task. Members can only change the status of their own tasks; managers and admins can edit everything.

![Task details](docs/screenshots/03-task-details.png)

### Analytics
Tasks by status and priority, tasks completed per day, workload per person and a per-project report.

![Analytics](docs/screenshots/04-analytics.png)

### Team and invitations
Admins invite teammates by email, choose their role, and manage pending invitations (resend or cancel).

![Team and invitations](docs/screenshots/05-team-invitations.png)

### Responsive
The layout adapts to phones.

<img src="docs/screenshots/06-mobile-dashboard.png" alt="Mobile dashboard" width="300">

```
projectflow/
├── database/schema.sql        MySQL tables
├── backend/
│   ├── public/index.php       API entry point + all routes
│   ├── src/core.php           config, DB, router, auth helpers
│   ├── src/Mailer.php         sends email (log / SMTP / PHP mail)
│   ├── src/Controllers/       Auth, Account, Invitations, Workspaces, Projects, Tasks, Comments, Dashboard, Analytics
│   ├── scripts/seed.php       demo data
│   └── .env.example
├── frontend/                  React app (src/pages, src/components, src/api.js)
└── deploy-apache.conf.example
```

## Requirements
PHP 8.1+ (with `pdo_mysql`), MySQL 8 or MariaDB 10.5+, Node.js 18+.

## 1. Database
```bash
mysql -u root -p < database/schema.sql
# Create a dedicated user (recommended):
mysql -u root -p -e "CREATE USER 'projectflow'@'localhost' IDENTIFIED BY 'choose-a-password';
                     GRANT ALL ON projectflow.* TO 'projectflow'@'localhost';"
```

## 2. Backend
```bash
cd backend
cp .env.example .env          # then edit DB_USER / DB_PASS
php scripts/seed.php          # optional demo data
php -S 127.0.0.1:8000 -t public public/index.php
```
Check it: `curl http://127.0.0.1:8000/api/auth/me` should answer `{"error":"Please sign in",...}`.

## 3. Frontend
```bash
cd frontend
npm install
npm run dev                   # http://localhost:5173
```
Vite proxies `/api` to the PHP server on port 8000, so sessions work without any CORS setup.

Demo logins (after seeding, password `password123`):
`alex@projectflow.test` (admin) · `priya@projectflow.test` (manager) · `sam@projectflow.test` / `lena@projectflow.test` (members).
Or just register a new account, which creates your own workspace.

## Password reset and email verification
- **Register** sends a confirmation email. Unverified users can still use the app, but see a banner with a *Resend email* button (limited to one per minute).
- **Forgot password?** on the login page emails a reset link (valid 1 hour, single use). The answer is identical whether or not the email exists, so the form cannot be used to find out who is registered.
- Tokens are random 256-bit values; only a SHA-256 hash is stored in the `auth_tokens` table. Resetting a password also marks the email as verified.

**Emails in development:** by default nothing is really sent. Each email is written to `backend/storage/mail.log`; open that file and copy the link.
To send real email, edit `backend/.env`:
```
APP_URL=https://your-site.com        # used to build the links
MAIL_DRIVER=smtp                     # log | smtp | mail
MAIL_FROM=no-reply@your-site.com
SMTP_HOST=smtp.gmail.com
SMTP_PORT=587
SMTP_SECURE=tls                      # tls (587) or ssl (465)
SMTP_USER=you@gmail.com
SMTP_PASS=your-app-password          # Gmail needs an "app password"
```
(`.env` files are never committed. The SMTP driver is a small built-in client, so test it with your provider before going live.)

**Upgrading an existing database** (created before this feature): run
`mysql -u root -p projectflow < database/migrations/001_email_verification_and_reset.sql` once. Existing users are treated as verified.
New installs get everything from `schema.sql`.

## Inviting teammates
Workspace admins open **Team → Invite a teammate**, enter an email and pick a role. The person gets an email with a link (valid 7 days):
- **New to ProjectFlow:** the link takes them to sign-up with the email pre-filled; because they came from their inbox, their email is treated as verified.
- **Already registered:** they sign in and click *Join*.
- The invite only works for the invited address. If someone signed in as a different account opens the link, they are asked to switch accounts.
- Admins see **Pending invitations** with *Resend* and *Cancel*. Re-inviting the same address replaces the old link; there is a one-minute cooldown between emails.
- Tokens are stored hashed (like password-reset tokens), single-use, and revocable.

**In development** (`MAIL_DRIVER=log`) no email is sent, so the Team page shows the invite link right after you send it, with a *Copy link* button. That box disappears automatically once you switch to real SMTP.

**Upgrading an existing database:** run `database/migrations/002_invitations.sql` once (safe to repeat).

## Roles
| | Admin | Manager | Member |
|---|:-:|:-:|:-:|
| Rename workspace, add/remove members, change roles | ✓ | | |
| Create / edit / archive / delete projects | ✓ | ✓ | |
| Create, edit, assign, delete tasks | ✓ | ✓ | |
| Change status of tasks (move on board) | all | all | own or unassigned |
| Comment, view everything in the workspace | ✓ | ✓ | ✓ |

Rules are enforced on the server (`backend/src/Controllers`), the UI just mirrors them.

## Production deployment
```bash
cd frontend && npm run build          # outputs frontend/dist
```
Serve `frontend/dist` as the site root and mount `backend/public` at `/api`; see `deploy-apache.conf.example`.
Put real DB credentials in `backend/.env`, use HTTPS (the session cookie becomes `Secure` automatically), and keep `.env` out of the web root.

If the frontend lives on a different origin, set `ALLOWED_ORIGIN` in `.env` and `VITE_API_BASE` (for example `https://api.example.com/api`) when building.

## API overview (all JSON, session cookie)
`POST /api/auth/register|login|logout|forgot|reset|verify`, `GET /api/auth/me`
`GET|POST /api/workspaces/:id/invitations`, `POST|DELETE /api/workspaces/:id/invitations/:inv[/resend]`, `GET /api/invitations/preview`, `POST /api/invitations/accept`
`GET|POST /api/workspaces`, `GET /api/workspaces/:id/{members,dashboard,analytics,activity,projects,tasks}`
`GET|PATCH|DELETE /api/projects/:id`, `GET|POST /api/projects/:id/tasks`
`GET|PATCH|DELETE /api/tasks/:id`, `POST /api/tasks/:id/move`, `GET|POST /api/tasks/:id/comments`
`GET /api/notifications`, `POST /api/notifications/read`

## Ideas for next steps
File attachments (the deck mentions them), project-level membership, email notifications (task reminders), "change password" inside Settings, tests (PHPUnit / Vitest).
