<?php

declare(strict_types=1);

namespace App\Console\Commands\Test;

use Illuminate\Console\Command;
use Illuminate\Mail\Message;
use Illuminate\Support\Facades\Config;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Str;
use Symfony\Component\Mailer\Exception\TransportExceptionInterface;

class TestEmailCommand extends Command
{
    /**
     * The name and signature of the console command.
     *
     * @var string
     */
    protected $signature = 'test:email
        { email : Email address to send the email to }
        { --mailer= : Mailer to send the email with (default: MAIL_MAILER) }';

    /**
     * The console command description.
     *
     * @var string
     */
    protected $description = 'This test command sends an email.';

    /**
     * Execute the console command.
     */
    public function handle(): int
    {
        /** @var string $email */
        $email = $this->argument('email');
        $mailerOption = $this->option('mailer');
        $mailer = is_string($mailerOption) && $mailerOption !== ''
            ? $mailerOption
            : (string) Config::get('mail.default');

        if (! is_array(Config::get('mail.mailers.'.$mailer))) {
            $this->error('Mailer "'.$mailer.'" is not defined in config/mail.php.');

            return self::FAILURE;
        }

        $this->info('Sending test email to "'.$email.'" using mailer "'.$mailer.'"...');

        try {
            Mail::mailer($mailer)->raw('Hello World!', function (Message $message) use ($email): void {
                $message->to($email)
                    ->subject('Test Email')
                    ->html('<h1>Hello World!</h1>');
            });
        } catch (TransportExceptionInterface $exception) {
            $this->error('Sending the test email failed: '.$exception->getMessage());
            foreach ($this->hintsFor($exception->getMessage()) as $hint) {
                $this->line(' - '.$hint);
            }

            return self::FAILURE;
        }

        $this->info('Test email sent.');

        return self::SUCCESS;
    }

    /**
     * @return array<int, string>
     */
    private function hintsFor(string $message): array
    {
        $message = Str::lower($message);
        $hints = [];

        if (Str::contains($message, ['timed out', 'connection refused', 'unable to connect', 'getaddrinfo', 'network is unreachable'])) {
            $hints[] = 'The mail server could not be reached. Check MAIL_HOST and MAIL_PORT.';
            $hints[] = 'Many hosting providers block outgoing SMTP ports (25, 465, 587). Ask your provider or use an HTTP API mailer.';
            $hints[] = 'If the mail server runs on the Docker host, "localhost" points to the container itself. Use the host\'s address instead (e.g. host.docker.internal).';
        }

        if (Str::contains($message, 'tls required')) {
            $hints[] = 'The mail server does not offer TLS (STARTTLS), and MAIL_REQUIRE_TLS=true refuses to send without it.';
            $hints[] = 'Use port 465 with MAIL_SCHEME=smtps, enable STARTTLS on the mail server, or set MAIL_REQUIRE_TLS=false.';
        } elseif (Str::contains($message, ['certificate', 'ssl', 'tls'])) {
            $hints[] = 'Port 465 expects TLS from the start (MAIL_SCHEME=smtps), port 587 upgrades with STARTTLS (MAIL_SCHEME=smtp).';
            $hints[] = 'If the mail server uses a self-signed certificate, set MAIL_VERIFY_PEER=false.';
        }

        if (Str::contains($message, ['authenticate', 'authentication', '535'])) {
            $hints[] = 'The mail server rejected the login. Check MAIL_USERNAME and MAIL_PASSWORD.';
        }

        return $hints;
    }
}
