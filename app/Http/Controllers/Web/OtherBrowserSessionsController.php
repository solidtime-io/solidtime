<?php

declare(strict_types=1);

namespace App\Http\Controllers\Web;

use App\Models\User;
use App\Service\AppSessionService;
use App\Service\IdentityConfirmationService;
use Illuminate\Auth\SessionGuard;
use Illuminate\Contracts\Auth\StatefulGuard;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Routing\Controller;
use Illuminate\Support\Facades\Cookie;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use Laravel\Fortify\Actions\ConfirmPassword;

class OtherBrowserSessionsController extends Controller
{
    /**
     * Log the user out of their other browser sessions and apps across all devices.
     */
    public function destroy(Request $request, StatefulGuard $guard, IdentityConfirmationService $identityConfirmationService, AppSessionService $appSessionService): RedirectResponse
    {
        /** @var User $user */
        $user = $request->user();

        // Users who can't confirm with a password (e.g. SSO) may log out other sessions without confirming.
        // Someone with a stolen session could only end the user's other sessions, while asking for a
        // confirmation would keep the user from ending the stolen one.
        if (! $identityConfirmationService->confirmsWithPassword($user)) {
            // Apps are logged out via their OAuth tokens, which works with every session driver
            $appSessionService->revokeAppSessions($user);

            // Without a password to rehash, other browser sessions can only be ended by deleting their stored records,
            // which needs the database session driver. Their API token cookies are invalidated with every driver.
            $appSessionService->endBrowserSessions($user, $request->session()->getId());

            if (config('session.driver') !== 'database') {
                throw ValidationException::withMessages([
                    'password' => __('Your apps were logged out, but signing out other browser sessions is unavailable on this instance. Contact your administrator.'),
                ]);
            }

            $this->rotateRememberToken($request, $guard, $user);

            return back(303);
        }

        $password = (string) $request->string('password');

        $confirmed = app(ConfirmPassword::class)($guard, $request->user(), $password);

        if (! $confirmed) {
            throw ValidationException::withMessages([
                'password' => __('The password is incorrect.'),
            ]);
        }

        $guard->logoutOtherDevices($password);

        $appSessionService->endBrowserSessions($user, $request->session()->getId());
        $appSessionService->revokeAppSessions($user);

        return back(303);
    }

    /**
     * Invalidates the remember-me cookies of other devices, which would otherwise sign them back in. Laravel does this
     * by rehashing the password, which these users don't have. This device gets a cookie with the new token if it had one.
     */
    protected function rotateRememberToken(Request $request, StatefulGuard $guard, User $user): void
    {
        $user->setRememberToken($token = Str::random(60));
        $user->timestamps = false;
        $user->save();

        if ($guard instanceof SessionGuard && $request->cookies->has($guard->getRecallerName())) {
            Cookie::queue(Cookie::forever(
                $guard->getRecallerName(),
                $user->getAuthIdentifier().'|'.$token.'|'.$guard->hashPasswordForCookie($user->getAuthPassword())
            ));
        }
    }
}
