<?php

declare(strict_types=1);

namespace App\Mail;

use Illuminate\Bus\Queueable;
use Illuminate\Mail\Mailable;
use Illuminate\Queue\SerializesModels;
use Illuminate\Support\Facades\URL;

/**
 * Sent to the previous email address of a user after it was changed.
 * After the change, password resets go to the new address, so this is the only way the previous owner learns about it.
 */
class AuthEmailChangedMail extends Mailable
{
    use Queueable, SerializesModels;

    public string $newEmail;

    public function __construct(string $newEmail)
    {
        $this->newEmail = $newEmail;
    }

    /**
     * Build the message.
     */
    public function build(): self
    {
        return $this->markdown('emails.auth-email-changed', [
            'newEmail' => $this->newEmail,
            'appUrl' => URL::to('/'),
        ])
            ->subject(__('The email address of your account was changed'));
    }
}
