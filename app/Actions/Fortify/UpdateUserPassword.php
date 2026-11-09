<?php

declare(strict_types=1);

namespace App\Actions\Fortify;

use App\Models\User;
use App\Service\AppSessionService;
use App\Service\IdentityConfirmationService;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Validator;
use Illuminate\Validation\ValidationException;
use Laravel\Fortify\Contracts\UpdatesUserPasswords;

class UpdateUserPassword implements UpdatesUserPasswords
{
    use PasswordValidationRules;

    /**
     * Validate and update the user's password.
     *
     * @param  array<string, string>  $input
     */
    public function update(User $user, array $input): void
    {
        // Users who may not log in with their password (e.g. SSO) have no password to change
        if (! app(IdentityConfirmationService::class)->confirmsWithPassword($user)) {
            throw ValidationException::withMessages([
                'current_password' => [__('Your account has no password to confirm this with. Contact your administrator.')],
            ])->errorBag('updatePassword');
        }

        Validator::make($input, [
            'current_password' => ['required', 'string', 'current_password:web'],
            'password' => $this->passwordRules(),
        ], [
            'current_password.current_password' => __('The provided password does not match your current password.'),
        ])->validateWithBag('updatePassword');

        $user->forceFill([
            'password' => Hash::make($input['password']),
        ])->save();

        // Log out other browsers, but not apps (e.g. the desktop app) and API tokens: the profile tells users who think
        // their account is compromised to log those out as well. Other browser sessions are ended by the
        // AuthenticateSession middleware once the password hash changed (Fortify updates the hash of the current
        // session), deleting their records keeps them from being listed as active sessions.
        app(AppSessionService::class)->endBrowserSessions($user, request()->hasSession() ? request()->session()->getId() : null);
    }
}
