<?php

declare(strict_types=1);

namespace Tests\Unit\Mail;

use App\Mail\AuthEmailChangedMail;
use PHPUnit\Framework\Attributes\CoversClass;
use Tests\TestCase;

#[CoversClass(AuthEmailChangedMail::class)]
class AuthEmailChangedMailTest extends TestCase
{
    public function test_mail_renders_content_correctly(): void
    {
        // Arrange
        $mail = new AuthEmailChangedMail('new@example.com');

        // Act
        $rendered = $mail->render();

        // Assert
        $this->assertStringContainsString('was changed to new@example.com', $rendered);
        $this->assertStringContainsString('contact your administrator immediately', $rendered);
        $this->assertSame('The email address of your account was changed', $mail->subject);
    }

    public function test_mail_uses_the_whitelabel_name(): void
    {
        // Arrange
        $this->actAsWhitelabeledInstance();
        $mail = new AuthEmailChangedMail('new@example.com');

        // Act
        $rendered = $mail->render();

        // Assert
        $this->assertStringContainsString('your Acme Time account was changed', $rendered);
        $this->assertStringContainsString('Go to Acme Time', $rendered);
        $this->assertStringNotContainsString('solidtime account', $rendered);
    }
}
