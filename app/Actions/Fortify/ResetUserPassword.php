<?php

declare(strict_types=1);

namespace App\Actions\Fortify;

use App\Models\User;
use App\Service\AppSessionService;
use App\Service\AuthenticationContract;
use Illuminate\Auth\Passwords\PasswordBroker;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Password;
use Illuminate\Support\Facades\Validator;
use Illuminate\Validation\ValidationException;
use Laravel\Fortify\Actions\DisableTwoFactorAuthentication;
use Laravel\Fortify\Contracts\ResetsUserPasswords;

class ResetUserPassword implements ResetsUserPasswords
{
    use PasswordValidationRules;

    /**
     * Validate and reset the user's forgotten password.
     *
     * @param  array<string, string>  $input
     */
    public function reset(User $user, array $input): void
    {
        if (! app(AuthenticationContract::class)->isPasswordLoginAllowed($user)) {
            /** @var PasswordBroker $broker */
            $broker = Password::broker(config('fortify.passwords'));
            $broker->deleteToken($user);

            throw ValidationException::withMessages([
                'email' => [__('This password reset link is invalid.')],
            ]);
        }

        Validator::make($input, [
            'password' => $this->passwordRules(),
        ])->validate();

        $user->forceFill([
            'password' => Hash::make($input['password']),
        ])->save();

        // Browser sessions are ended, apps (e.g. the desktop app) and API tokens are not: the reset page tells users who
        // think their account is compromised to log those out as well. The AuthenticateSession middleware logs browser
        // sessions out once the password hash changed, deleting the records only keeps them from being listed as active
        // sessions.
        $appSessionService = app(AppSessionService::class);
        $appSessionService->endBrowserSessions($user);

        // A never verified account may have been registered by someone else with the owner's address. The owner set
        // nothing up on it, so a reset that claims it also ends every app login and API token and turns off two-factor
        // authentication: otherwise those of the other person would start working once the owner verifies the email.
        if (! $user->hasVerifiedEmail()) {
            $appSessionService->revokeAppSessions($user);
            $appSessionService->revokeApiTokens($user);
            app(DisableTwoFactorAuthentication::class)($user);
        }
    }
}
