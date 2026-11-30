<?php
declare(strict_types=1);

/** Invite people to a workspace by email. Only a SHA-256 hash of each invite token is stored. */
final class InvitationController
{
    private const TTL = 60 * 60 * 24 * 7; // 7 days
    private const COOLDOWN = 60;          // seconds between emails to the same address
    private const MAX_PENDING = 50;

    private static function pendingWhere(): string
    {
        return 'accepted_at IS NULL AND revoked_at IS NULL';
    }

    private static function shape(array $r): array
    {
        $r['expired'] = (bool) $r['expired'];
        return $r;
    }

    private const LIST_SQL = "SELECT i.id, i.email, i.role, i.sent_at, i.expires_at, (i.expires_at <= NOW()) AS expired, u.name AS inviter_name
        FROM invitations i LEFT JOIN users u ON u.id = i.invited_by";

    /** Emails the invite. Returns [sent?, link-for-dev-mode-or-null]. */
    private static function deliver(int $wid, string $email, string $role, string $raw): array
    {
        $ws = Db::val('SELECT name FROM workspaces WHERE id = ?', [$wid]);
        $inviter = Auth::user()['name'];
        $url = AccountController::link('/invite', $raw);
        $roleLabel = ucfirst($role);
        $sent = true;
        try {
            Mailer::send(
                $email,
                "$inviter invited you to $ws on ProjectFlow",
                AccountController::layout(
                    "You're invited to $ws",
                    "$inviter invited you to join the \"$ws\" workspace on ProjectFlow as a $roleLabel.",
                    $url,
                    'Accept invitation',
                    'This invitation expires in 7 days. If you were not expecting it, you can ignore this email.'
                ),
                "$inviter invited you to join \"$ws\" on ProjectFlow as a $roleLabel.\n\nAccept the invitation (valid 7 days):\n$url\n\nIf you were not expecting this, ignore this email."
            );
        } catch (Throwable $e) {
            error_log('Invitation email failed: ' . $e->getMessage());
            $sent = false;
        }
        // In development (MAIL_DRIVER=log) nothing is really emailed, so hand the link back to the admin.
        $devLink = Config::get('MAIL_DRIVER', 'log') === 'log' ? $url : null;
        return [$sent, $devLink];
    }

    public static function list(array $p): array
    {
        Auth::requireRole($p['wid'], ['admin']);
        $rows = Db::all(self::LIST_SQL . ' WHERE i.workspace_id = ? AND ' . str_replace(['accepted_at', 'revoked_at'], ['i.accepted_at', 'i.revoked_at'], self::pendingWhere()) . ' ORDER BY i.id DESC', [$p['wid']]);
        return ['invitations' => array_map([self::class, 'shape'], $rows)];
    }

    public static function create(array $p): array
    {
        Auth::requireRole($p['wid'], ['admin']);
        $email = strtolower(Req::str('email', 190) ?? '');
        $role = Util::enum(Req::str('role') ?? 'member', Auth::ROLES, 'role');
        if (!filter_var($email, FILTER_VALIDATE_EMAIL)) {
            throw new HttpError(422, 'Enter a valid email address', ['email' => 'Enter a valid email address']);
        }
        $existing = Db::val('SELECT id FROM users WHERE email = ?', [$email]);
        if ($existing && Util::isMember($p['wid'], (int) $existing)) {
            throw new HttpError(422, 'That person is already in this workspace', ['email' => 'Already a member']);
        }
        $recent = Db::val(
            'SELECT 1 FROM invitations WHERE workspace_id = ? AND email = ? AND ' . self::pendingWhere() . ' AND sent_at > DATE_SUB(NOW(), INTERVAL ? SECOND) LIMIT 1',
            [$p['wid'], $email, self::COOLDOWN]
        );
        if ($recent) throw new HttpError(429, 'An invitation was just sent to that address. Please wait a minute.', ['email' => 'Just invited']);
        $pending = (int) Db::val('SELECT COUNT(*) FROM invitations WHERE workspace_id = ? AND ' . self::pendingWhere() . ' AND expires_at > NOW()', [$p['wid']]);
        if ($pending >= self::MAX_PENDING) throw new HttpError(422, 'Too many pending invitations. Revoke some first.');

        $raw = bin2hex(random_bytes(32));
        $id = Db::tx(function () use ($p, $email, $role, $raw) {
            // A new invite to the same address replaces any older pending one.
            Db::run('UPDATE invitations SET revoked_at = NOW() WHERE workspace_id = ? AND email = ? AND ' . self::pendingWhere(), [$p['wid'], $email]);
            return Db::insert(
                'INSERT INTO invitations (workspace_id, email, role, token_hash, invited_by, expires_at) VALUES (?,?,?,?,?,DATE_ADD(NOW(), INTERVAL ? SECOND))',
                [$p['wid'], $email, $role, hash('sha256', $raw), Auth::id(), self::TTL]
            );
        });
        [$sent, $devLink] = self::deliver($p['wid'], $email, $role, $raw);
        Util::log($p['wid'], "invited $email as $role");
        return [
            'invitation' => self::shape(Db::one(self::LIST_SQL . ' WHERE i.id = ?', [$id])),
            'email_sent' => $sent,
            'invite_url' => $devLink,
        ];
    }

    public static function resend(array $p): array
    {
        Auth::requireRole($p['wid'], ['admin']);
        $inv = Db::one('SELECT * FROM invitations WHERE id = ? AND workspace_id = ? AND ' . self::pendingWhere(), [$p['id'], $p['wid']]);
        if (!$inv) throw new HttpError(404, 'Invitation not found');
        if (strtotime($inv['sent_at'] . ' UTC') > time() - self::COOLDOWN) {
            throw new HttpError(429, 'An invitation was just sent. Please wait a minute.');
        }
        $raw = bin2hex(random_bytes(32));
        Db::run(
            'UPDATE invitations SET token_hash = ?, sent_at = NOW(), expires_at = DATE_ADD(NOW(), INTERVAL ? SECOND) WHERE id = ?',
            [hash('sha256', $raw), self::TTL, $inv['id']]
        );
        [$sent, $devLink] = self::deliver($p['wid'], $inv['email'], $inv['role'], $raw);
        return [
            'invitation' => self::shape(Db::one(self::LIST_SQL . ' WHERE i.id = ?', [$inv['id']])),
            'email_sent' => $sent,
            'invite_url' => $devLink,
        ];
    }

    public static function revoke(array $p): array
    {
        Auth::requireRole($p['wid'], ['admin']);
        $n = Db::run('UPDATE invitations SET revoked_at = NOW() WHERE id = ? AND workspace_id = ? AND ' . self::pendingWhere(), [$p['id'], $p['wid']]);
        if (!$n) throw new HttpError(404, 'Invitation not found');
        return ['ok' => true];
    }

    /** Looks up an invite by raw token. Returns [row|null, status] where status is ok|expired|used|invalid. */
    private static function find(string $raw): array
    {
        if ($raw === '') return [null, 'invalid'];
        $row = Db::one(
            'SELECT i.*, (i.expires_at <= NOW()) AS is_expired, w.name AS workspace_name, u.name AS inviter_name
             FROM invitations i JOIN workspaces w ON w.id = i.workspace_id LEFT JOIN users u ON u.id = i.invited_by
             WHERE i.token_hash = ?',
            [hash('sha256', $raw)]
        );
        if (!$row || $row['revoked_at'] !== null) return [null, 'invalid'];
        if ($row['accepted_at'] !== null) return [null, 'used'];
        if ($row['is_expired']) return [null, 'expired'];
        return [$row, 'ok'];
    }

    /** Used by registration: does this token belong to a live invite for exactly this email? */
    public static function tokenMatchesEmail(string $raw, string $email): bool
    {
        [$row] = self::find($raw);
        return $row !== null && $row['email'] === $email;
    }

    /** Public: lets the invite page show who invited you before you sign in. */
    public static function preview(): array
    {
        [$row, $status] = self::find((string) ($_GET['token'] ?? ''));
        if (!$row) return ['valid' => false, 'reason' => $status];
        return [
            'valid' => true,
            'workspace_name' => $row['workspace_name'],
            'inviter_name' => $row['inviter_name'],
            'role' => $row['role'],
            'email' => $row['email'],
            'account_exists' => (bool) Db::val('SELECT 1 FROM users WHERE email = ?', [$row['email']]),
        ];
    }

    public static function accept(): array
    {
        $me = Auth::user();
        [$row, $status] = self::find((string) (Req::body()['token'] ?? ''));
        if (!$row) {
            $msg = ['expired' => 'This invitation has expired. Ask the admin to send a new one.', 'used' => 'This invitation was already used.'][$status]
                ?? 'This invitation is invalid or was cancelled.';
            throw new HttpError(400, $msg);
        }
        if (strtolower($me['email']) !== $row['email']) {
            throw new HttpError(403, "This invitation was sent to {$row['email']}, but you are signed in as {$me['email']}. Sign out and use the invited address.");
        }

        Db::tx(function () use ($row, $me) {
            $n = Db::run(
                'UPDATE invitations SET accepted_at = NOW() WHERE id = ? AND accepted_at IS NULL AND revoked_at IS NULL AND expires_at > NOW()',
                [$row['id']]
            );
            if ($n !== 1) throw new HttpError(400, 'This invitation is no longer valid.');
            // Already a member? Keep their current role rather than silently changing it.
            Db::run('INSERT IGNORE INTO memberships (user_id, workspace_id, role) VALUES (?,?,?)', [$me['id'], $row['workspace_id'], $row['role']]);
            // Clicking a link that was emailed to this address proves they own it.
            Db::run('UPDATE users SET email_verified_at = COALESCE(email_verified_at, NOW()) WHERE id = ?', [$me['id']]);
        });
        Util::log((int) $row['workspace_id'], "joined the workspace as {$row['role']}");
        $ws = Db::one('SELECT w.id, w.name, m.role FROM workspaces w JOIN memberships m ON m.workspace_id = w.id WHERE w.id = ? AND m.user_id = ?', [$row['workspace_id'], $me['id']]);
        return ['workspace' => $ws];
    }
}
