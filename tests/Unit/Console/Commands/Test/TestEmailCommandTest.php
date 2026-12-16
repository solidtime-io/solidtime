<?php

declare(strict_types=1);

namespace Tests\Unit\Console\Commands\Test;

use App\Console\Commands\Test\TestEmailCommand;
use Illuminate\Mail\MailManager;
use Illuminate\Mail\Transport\ArrayTransport;
use Illuminate\Support\Facades\Config;
use Illuminate\Support\Facades\Mail;
use PHPUnit\Framework\Attributes\CoversClass;
use Symfony\Component\Mailer\Exception\TransportException;
use Symfony\Component\Mailer\SentMessage;
use Symfony\Component\Mailer\Transport\AbstractTransport;
use Tests\TestCase;

#[CoversClass(TestEmailCommand::class)]
class TestEmailCommandTest extends TestCase
{
    protected function setUp(): void
    {
        parent::setUp();
        // The base test case fakes mail, but this command is about the real transports.
        Mail::swap(new MailManager($this->app));
    }

    public function test_it_sends_a_test_email_with_the_default_mailer(): void
    {
        // Act
        $command = $this->artisan('test:email', ['email' => 'test@test.test']);

        // Assert
        $command->expectsOutput('Sending test email to "test@test.test" using mailer "array"...')
            ->expectsOutput('Test email sent.')
            ->assertExitCode(0);
        $command->run();
        $this->assertSentMessageCount('array', 1);
    }

    public function test_it_sends_a_test_email_with_the_given_mailer(): void
    {
        // Arrange
        Config::set('mail.mailers.array_backup', ['transport' => 'array']);

        // Act
        $command = $this->artisan('test:email', ['email' => 'test@test.test', '--mailer' => 'array_backup']);

        // Assert
        $command->expectsOutput('Sending test email to "test@test.test" using mailer "array_backup"...')
            ->expectsOutput('Test email sent.')
            ->assertExitCode(0);
        $command->run();
        $this->assertSentMessageCount('array_backup', 1);
        $this->assertSentMessageCount('array', 0);
    }

    public function test_it_fails_if_the_mailer_is_not_defined(): void
    {
        // Act
        $command = $this->artisan('test:email', ['email' => 'test@test.test', '--mailer' => 'does_not_exist']);

        // Assert
        $command->expectsOutput('Mailer "does_not_exist" is not defined in config/mail.php.')
            ->assertExitCode(1);
    }

    public function test_it_shows_hints_if_the_mail_server_can_not_be_reached(): void
    {
        // Arrange
        Config::set('mail.mailers.unreachable', [
            'transport' => 'smtp',
            'host' => '127.0.0.1',
            'port' => 1,
            'timeout' => 1,
        ]);

        // Act
        $command = $this->artisan('test:email', ['email' => 'test@test.test', '--mailer' => 'unreachable']);

        // Assert
        $command->expectsOutputToContain('Sending the test email failed: Connection could not be established')
            ->expectsOutputToContain('The mail server could not be reached.')
            ->assertExitCode(1);
    }

    public function test_it_shows_hints_if_tls_is_required_but_not_offered(): void
    {
        // Arrange
        Mail::extend('tls_required', fn () => new class extends AbstractTransport
        {
            protected function doSend(SentMessage $message): void
            {
                throw new TransportException('TLS required but neither TLS or STARTTLS are in use.');
            }

            public function __toString(): string
            {
                return 'tls_required';
            }
        });
        Config::set('mail.mailers.tls_required', ['transport' => 'tls_required']);

        // Act
        $command = $this->artisan('test:email', ['email' => 'test@test.test', '--mailer' => 'tls_required']);

        // Assert
        $command->expectsOutputToContain('TLS required but neither TLS or STARTTLS are in use.')
            ->expectsOutputToContain('MAIL_REQUIRE_TLS=true refuses to send without it.')
            ->doesntExpectOutputToContain('MAIL_VERIFY_PEER')
            ->assertExitCode(1);
    }

    private function assertSentMessageCount(string $mailer, int $count): void
    {
        $transport = Mail::mailer($mailer)->getSymfonyTransport();
        $this->assertInstanceOf(ArrayTransport::class, $transport);
        $this->assertCount($count, $transport->messages());
    }
}
