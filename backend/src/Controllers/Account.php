<?php
declare(strict_types=1);

/** One-time tokens for email verification and password reset. Only a SHA-256 hash is stored. */
final class TokenService
{
    public const TTL = ['verify' => 60 * 60 * 24, 'reset' => 60 * 60];
    private const COOLDOWN = 60; // seconds between emails of the same type for one user

    public static function recentlyIssued(int $userId, string $type): bool
    {
        return (bool) Db::val(
            'SELECT 1 FROM auth_tokens WHERE user_id = ? AND type = ? AND created_at > DATE_SUB(NOW(), INTERVAL ? SECOND) LIMIT 1',
            [$userId, $type, self::COOLDOWN]
        );
    }

    /** Creates a token, invalidating older unused ones. Returns the raw token (only ever sent by email). */
    public static function issue(int $userId, string $type): string
    {
        $raw = bin2hex(random_bytes(32));
        Db::tx(function () use ($userId, $type, $raw) {
            Db::run('UPDATE auth_tokens SET used_at = NOW() WHERE user_id = ? AND type = ? AND used_at IS NULL', [$userId, $type]);
            Db::run(
                'INSERT INTO auth_tokens (user_id, type, token_hash, expires_at) VALUES (?,?,?,DATE_ADD(NOW(), INTERVAL ? SECOND))',
                [$userId, $type, hash('sha256', $raw), self::TTL[$type]]
            );
        });
        return $raw;
    }

    public static function isValid(string $raw, string $type): bool
    {
        return (bool) Db::val(
            'SELECT 1 FROM auth_tokens WHERE token_hash = ? AND type = ? AND used_at IS NULL AND expires_at > NOW()',
            [hash('sha256', $raw), $type]
        );
    }

    /** Atomically marks the token used. Returns the user id, or null if invalid/expired/already used. */
    public static function consume(string $raw, string $type): ?int
    {
        $hash = hash('sha256', $raw);
        $n = Db::run(
            'UPDATE auth_tokens SET used_at = NOW() WHERE token_hash = ? AND type = ? AND used_at IS NULL AND expires_at > NOW()',
            [$hash, $type]
        );
        if ($n !== 1) return null;
        return (int) Db::val('SELECT user_id FROM auth_tokens WHERE token_hash = ?', [$hash]);
    }
}

final class AccountController
{
    public static function link(string $path, string $token): string
    {
        return rtrim(Config::get('APP_URL', 'http://localhost:5173'), '/') . $path . '?token=' . $token;
    }

    public static function layout(string $heading, string $intro, string $url, string $button, string $footer): string
    {
        $h = fn(string $s) => htmlspecialchars($s, ENT_QUOTES, 'UTF-8');
        return '<div style="font-family:Arial,sans-serif;max-width:480px;margin:0 auto;padding:24px;color:#1e293b">'
            . '<h2 style="margin:0 0 12px">' . $h($heading) . '</h2><p style="line-height:1.5">' . $h($intro) . '</p>'
            . '<p style="margin:24px 0"><a href="' . $h($url) . '" style="background:#4f46e5;color:#fff;padding:12px 20px;border-radius:8px;text-decoration:none;font-weight:bold">' . $h($button) . '</a></p>'
            . '<p style="font-size:13px;color:#64748b;line-height:1.5">Or paste this link into your browser:<br>' . $h($url) . '</p>'
            . '<p style="font-size:13px;color:#64748b">' . $h($footer) . '</p></div>';
    }

    /** Sends the verification email. Failures are logged, never thrown, so signup is not blocked by mail problems. */
    public static function sendVerification(int $userId, string $name, string $email): void
    {
        try {
            $url = self::link('/verify-email', TokenService::issue($userId, 'verify'));
            $first = explode(' ', $name)[0];
            Mailer::send(
                $email,
                'Confirm your ProjectFlow email',
                self::layout("Welcome, $first!", 'Please confirm your email address to finish setting up your ProjectFlow account.', $url, 'Confirm email', 'This link expires in 24 hours. If you did not create an account, ignore this email.'),
                "Welcome, $first!\n\nConfirm your email address by opening this link (valid for 24 hours):\n$url\n\nIf you did not create an account, ignore this email."
            );
        } catch (Throwable $e) {
            error_log('Verification email failed: ' . $e->getMessage());
        }
    }

    /** Always answers the same way so the endpoint cannot be used to discover which emails are registered. */
    public static function forgot(): array
    {
        $email = strtolower(Req::str('email') ?? '');
        $generic = ['message' => 'If an account exists for that email, a reset link is on its way.'];
        if (!filter_var($email, FILTER_VALIDATE_EMAIL)) return $generic;

        $u = Db::one('SELECT id, name FROM users WHERE email = ?', [$email]);
        if (!$u || TokenService::recentlyIssued((int) $u['id'], 'reset')) return $generic;

        try {
            $url = self::link('/reset-password', TokenService::issue((int) $u['id'], 'reset'));
            Mailer::send(
                $email,
                'Reset your ProjectFlow password',
                self::layout('Reset your password', 'We received a request to reset the password for your ProjectFlow account.', $url, 'Choose a new password', 'This link expires in 1 hour and works once. If you did not ask for this, you can safely ignore this email; your password will not change.'),
                "We received a request to reset your ProjectFlow password.\n\nChoose a new password here (valid for 1 hour, one use):\n$url\n\nIf you did not ask for this, ignore this email; your password will not change."
            );
        } catch (Throwable $e) {
            error_log('Reset email failed: ' . $e->getMessage());
        }
        return $generic;
    }

    /** Lets the reset page tell the user up front if the link is dead. */
    public static function checkReset(): array
    {
        $token = (string) ($_GET['token'] ?? '');
        return ['valid' => $token !== '' && TokenService::isValid($token, 'reset')];
    }

    public static function reset(): array
    {
        $token = (string) (Req::body()['token'] ?? '');
        $password = (string) (Req::body()['password'] ?? '');
        // Validate the password first so a typo does not burn the one-time token.
        if (strlen($password) < 8) {
            throw new HttpError(422, 'Password must be at least 8 characters', ['password' => 'At least 8 characters']);
        }
        if (strlen($password) > 200) throw new HttpError(422, 'Password is too long', ['password' => 'Too long']);

        $uid = $token === '' ? null : TokenService::consume($token, 'reset');
        if (!$uid) throw new HttpError(400, 'This reset link is invalid or has expired. Please request a new one.');

        Db::run(
            'UPDATE users SET password_hash = ?, email_verified_at = COALESCE(email_verified_at, NOW()) WHERE id = ?',
            [password_hash($password, PASSWORD_DEFAULT), $uid]
        );
        // Owning the inbox proves the email, and any other pending reset links are now void.
        Db::run('UPDATE auth_tokens SET used_at = NOW() WHERE user_id = ? AND used_at IS NULL', [$uid]);
        return ['message' => 'Password updated. You can sign in now.'];
    }

    public static function verify(): array
    {
        $token = (string) (Req::body()['token'] ?? '');
        $uid = $token === '' ? null : TokenService::consume($token, 'verify');
        if (!$uid) throw new HttpError(400, 'This confirmation link is invalid or has expired. Sign in and request a new one.');
        Db::run('UPDATE users SET email_verified_at = COALESCE(email_verified_at, NOW()) WHERE id = ?', [$uid]);
        return ['message' => 'Email confirmed. Thank you!'];
    }

    public static function resend(): array
    {
        $u = Db::one('SELECT id, name, email, email_verified_at FROM users WHERE id = ?', [Auth::id()]);
        if ($u['email_verified_at'] !== null) return ['message' => 'Your email is already confirmed.'];
        if (TokenService::recentlyIssued((int) $u['id'], 'verify')) {
            throw new HttpError(429, 'A confirmation email was just sent. Please wait a minute before asking again.');
        }
        self::sendVerification((int) $u['id'], $u['name'], $u['email']);
        return ['message' => 'Confirmation email sent. Check your inbox.'];
    }
}
