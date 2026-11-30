<?php
declare(strict_types=1);

/**
 * Sends email. Driver chosen by MAIL_DRIVER in .env:
 *   log  - append the email to backend/storage/mail.log (development default, nothing is sent)
 *   smtp - talk to an SMTP server directly (Gmail, Mailgun, Brevo, your host...)
 *   mail - PHP's built-in mail() (needs a configured sendmail on the server)
 */
final class Mailer
{
    public static function send(string $to, string $subject, string $html, string $text): void
    {
        $to = self::clean($to);
        $subject = self::clean($subject);
        if (!filter_var($to, FILTER_VALIDATE_EMAIL)) throw new RuntimeException('Invalid recipient');

        $driver = Config::get('MAIL_DRIVER', 'log');
        $from = self::clean(Config::get('MAIL_FROM', 'no-reply@projectflow.local'));
        $fromName = self::clean(Config::get('MAIL_FROM_NAME', 'ProjectFlow'));

        if ($driver === 'log') {
            $dir = dirname(__DIR__) . '/storage';
            if (!is_dir($dir)) mkdir($dir, 0775, true);
            $entry = sprintf("=== %s UTC ===\nTo: %s\nSubject: %s\n\n%s\n\n", date('Y-m-d H:i:s'), $to, $subject, $text);
            file_put_contents($dir . '/mail.log', $entry, FILE_APPEND | LOCK_EX);
            return;
        }

        $boundary = 'pf_' . bin2hex(random_bytes(8));
        $headers = [
            'From: ' . self::encodeName($fromName) . " <$from>",
            'MIME-Version: 1.0',
            "Content-Type: multipart/alternative; boundary=\"$boundary\"",
        ];
        $body = "--$boundary\r\nContent-Type: text/plain; charset=UTF-8\r\nContent-Transfer-Encoding: quoted-printable\r\n\r\n"
            . quoted_printable_encode($text)
            . "\r\n--$boundary\r\nContent-Type: text/html; charset=UTF-8\r\nContent-Transfer-Encoding: quoted-printable\r\n\r\n"
            . quoted_printable_encode($html)
            . "\r\n--$boundary--\r\n";
        $encSubject = '=?UTF-8?B?' . base64_encode($subject) . '?=';

        if ($driver === 'mail') {
            if (!mail($to, $encSubject, $body, implode("\r\n", $headers))) throw new RuntimeException('mail() failed');
            return;
        }
        if ($driver === 'smtp') {
            $headers[] = "To: <$to>";
            $headers[] = "Subject: $encSubject";
            $headers[] = 'Date: ' . date('r');
            $headers[] = 'Message-ID: <' . bin2hex(random_bytes(12)) . '@' . (explode('@', $from)[1] ?? 'projectflow.local') . '>';
            self::smtp($from, $to, implode("\r\n", $headers) . "\r\n\r\n" . $body);
            return;
        }
        throw new RuntimeException("Unknown MAIL_DRIVER '$driver'");
    }

    /** Strip CR/LF so user-controlled values can never inject extra headers or SMTP commands. */
    private static function clean(string $s): string
    {
        return trim(str_replace(["\r", "\n", "\0"], '', $s));
    }

    private static function encodeName(string $n): string
    {
        return preg_match('/^[\x20-\x7E]*$/', $n) ? '"' . str_replace('"', '', $n) . '"' : '=?UTF-8?B?' . base64_encode($n) . '?=';
    }

    private static function smtp(string $from, string $to, string $message): void
    {
        $host = Config::get('SMTP_HOST', '');
        $port = (int) Config::get('SMTP_PORT', '587');
        $secure = strtolower(Config::get('SMTP_SECURE', 'tls'));
        $user = Config::get('SMTP_USER', '');
        $pass = Config::get('SMTP_PASS', '');
        if ($host === '') throw new RuntimeException('SMTP_HOST is not set');

        $fp = @stream_socket_client(($secure === 'ssl' ? 'ssl://' : 'tcp://') . "$host:$port", $errno, $errstr, 15);
        if (!$fp) throw new RuntimeException("SMTP connect failed: $errstr");
        stream_set_timeout($fp, 15);

        $read = function () use ($fp): array {
            $text = '';
            while (($line = fgets($fp, 1024)) !== false) {
                $text .= $line;
                if (strlen($line) < 4 || $line[3] === ' ') break; // last line of a (multi-line) reply
            }
            return [(int) substr($text, 0, 3), $text];
        };
        $cmd = function (string $c, array $ok) use ($fp, $read): string {
            fwrite($fp, $c . "\r\n");
            [$code, $text] = $read();
            if (!in_array($code, $ok, true)) throw new RuntimeException('SMTP error: ' . trim($text));
            return $text;
        };

        try {
            [$code] = $read();
            if ($code !== 220) throw new RuntimeException('SMTP greeting failed');
            $name = 'projectflow.local';
            $cmd("EHLO $name", [250]);
            if ($secure === 'tls') {
                $cmd('STARTTLS', [220]);
                if (!stream_socket_enable_crypto($fp, true, STREAM_CRYPTO_METHOD_TLS_CLIENT)) throw new RuntimeException('TLS negotiation failed');
                $cmd("EHLO $name", [250]);
            }
            if ($user !== '') {
                $cmd('AUTH LOGIN', [334]);
                $cmd(base64_encode($user), [334]);
                $cmd(base64_encode($pass), [235]);
            }
            $cmd("MAIL FROM:<$from>", [250]);
            $cmd("RCPT TO:<$to>", [250, 251]);
            $cmd('DATA', [354]);
            // Dot-stuff lines starting with "." and terminate with CRLF.CRLF
            $message = preg_replace('/^\./m', '..', str_replace(["\r\n", "\n"], "\r\n", $message));
            fwrite($fp, $message . "\r\n.\r\n");
            [$code, $text] = $read();
            if ($code !== 250) throw new RuntimeException('SMTP rejected message: ' . trim($text));
            $cmd('QUIT', [221]);
        } finally {
            fclose($fp);
        }
    }
}
