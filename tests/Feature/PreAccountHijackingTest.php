<?php

declare(strict_types=1);

namespace Tests\Feature;

use App\Actions\Fortify\ResetUserPassword;
use App\Http\Middleware\EnsureEmailIsVerified;
use App\Models\User;
use Illuminate\Auth\Notifications\ResetPassword;
use Illuminate\Support\Facades\Config;
use Illuminate\Support\Facades\Notification;
use Illuminate\Support\Facades\URL;
use Illuminate\Testing\TestResponse;
use Laravel\Passport\Passport;
use PHPUnit\Framework\Attributes\CoversClass;
use PHPUnit\Framework\Attributes\TestWith;
use PragmaRX\Google2FA\Google2FA;
use Symfony\Component\HttpFoundation\Response;
use Tests\TestCaseWithDatabase;

/**
 * Replays the reported attack: the attacker registers the victim's address, keeps a
 * session and an API cookie, the victim resets the password and verifies the email.
 */
#[CoversClass(ResetUserPassword::class)]
class PreAccountHijackingTest extends TestCaseWithDatabase
{
    #[TestWith(['database'])]
    #[TestWith(['file'])]
    public function test_attacker_who_pre_registered_the_address_has_no_access_after_the_victim_resets_and_verifies(string $sessionDriver): void
    {
        // Arrange: the attacker pre-registers the victim's address
        Config::set('app.enable_registration', 'on');
        Config::set('session.driver', $sessionDriver);
        $this->post('/register', [
            'name' => 'Victim',
            'email' => 'victim@company.test',
            'password' => 'AttackerPw123!',
            'password_confirmation' => 'AttackerPw123!',
            'terms' => true,
        ])->assertRedirect();
        $attackerSession = $this->app['session']->getId();
        $user = User::query()->where('email', 'victim@company.test')->firstOrFail();
        $this->assertFalse($user->hasVerifiedEmail());

        // The attacker keeps an API cookie, which the API rejects while the email is unverified
        $this->freshClient();
        $response = $this->withCookie(config('session.cookie'), $attackerSession)->get('/email/verify');
        $response->assertOk();
        $attackerApiCookie = $response->getCookie(Passport::cookie())?->getValue();
        $this->assertNotNull($attackerApiCookie);
        // The cookie contains the CSRF token of the session it was issued to, the attacker knows it
        $attackerCsrfToken = $this->app['session']->token();
        // The cookie authenticates, only the unverified email keeps the attacker out (403, not 401)
        $this->freshClient();
        $this->callApiWithCookie($attackerApiCookie, $attackerCsrfToken)->assertForbidden();
        $this->travel(1)->seconds();

        // Act: the victim claims the account via password reset and verifies the email
        $this->freshClient();
        $this->resetPassword($user, 'VictimPw456!');

        // Assert: the attacker's old session is logged out and mints no new API cookie
        $this->freshClient();
        $response = $this->withCookie(config('session.cookie'), $attackerSession)->get('/email/verify');
        $response->assertRedirect(route('login'));
        $this->assertNull($response->getCookie(Passport::cookie()));

        // The victim verifies the email
        $this->freshClient();
        $verificationUrl = URL::temporarySignedRoute('verification.verify', now()->addHour(), [
            'id' => $user->getKey(),
            'hash' => sha1('victim@company.test'),
        ]);
        $this->actingAs($user->fresh())->get($verificationUrl)->assertRedirect();
        $this->assertTrue($user->fresh()->hasVerifiedEmail());

        // The attacker's old session stays logged out once the account is verified
        $this->freshClient();
        $response = $this->withCookie(config('session.cookie'), $attackerSession)->get(route('dashboard'));
        $response->assertRedirect(route('login'));
        $this->assertNull($response->getCookie(Passport::cookie()));

        // The attacker's API cookie was issued before the reset, so the API rejects it now that the email is verified
        $this->freshClient();
        $this->callApiWithCookie($attackerApiCookie, $attackerCsrfToken)->assertUnauthorized();
    }

    public function test_two_factor_authentication_the_attacker_turned_on_is_off_after_the_victim_resets_the_password(): void
    {
        // Arrange: the attacker turned on two-factor authentication on the unverified account, which
        // was possible before unverified users were kept away from the two-factor routes
        $user = User::factory()->unverified()->create([
            'email' => 'victim@company.test',
            'two_factor_secret' => encrypt((new Google2FA)->generateSecretKey()),
            'two_factor_recovery_codes' => encrypt(json_encode(['code'])),
            'two_factor_confirmed_at' => now(),
        ]);

        // Act
        $this->freshClient();
        $this->resetPassword($user, 'VictimPw456!');

        // Assert: the victim logs in without a code from the attacker's authenticator
        $this->assertNull($user->fresh()->two_factor_secret);
        $this->assertNull($user->fresh()->two_factor_confirmed_at);
        $this->freshClient();
        $this->post('/login', ['email' => 'victim@company.test', 'password' => 'VictimPw456!'])
            ->assertRedirect(route('dashboard'));
        $this->assertAuthenticatedAs($user);
    }

    public function test_two_factor_authentication_turned_on_through_the_routes_by_an_unverified_user_is_off_after_a_password_reset(): void
    {
        // Arrange: the unverified user turns on two-factor authentication through the routes. Those
        // require a verified email, so that check is switched off here: the reset alone must undo it.
        Config::set('app.enable_registration', 'on');
        $this->post('/register', [
            'name' => 'Victim',
            'email' => 'victim@company.test',
            'password' => 'AttackerPw123!',
            'password_confirmation' => 'AttackerPw123!',
            'terms' => true,
        ])->assertRedirect();
        $user = User::query()->where('email', 'victim@company.test')->firstOrFail();
        $this->assertFalse($user->hasVerifiedEmail());
        $this->withoutMiddleware(EnsureEmailIsVerified::class);
        $this->post('/user/confirm-password', ['password' => 'AttackerPw123!'])->assertSessionHasNoErrors();
        $this->post('/user/two-factor-authentication')->assertSessionHasNoErrors();
        $this->post('/user/confirmed-two-factor-authentication', [
            'code' => (new Google2FA)->getCurrentOtp(decrypt($user->fresh()->two_factor_secret)),
        ])->assertSessionHasNoErrors();
        $this->assertNotNull($user->fresh()->two_factor_confirmed_at);
        $this->app->forgetInstance(EnsureEmailIsVerified::class);

        // Act
        $this->freshClient();
        $this->resetPassword($user, 'VictimPw456!');

        // Assert: two-factor authentication is off, the new password logs in without a code
        $this->assertNull($user->fresh()->two_factor_secret);
        $this->assertNull($user->fresh()->two_factor_confirmed_at);
        $this->freshClient();
        $this->post('/login', ['email' => 'victim@company.test', 'password' => 'VictimPw456!'])
            ->assertRedirect(route('dashboard'));
        $this->assertAuthenticatedAs($user);
    }

    public function test_password_reset_keeps_two_factor_authentication_of_verified_users(): void
    {
        // Arrange
        $user = User::factory()->create([
            'two_factor_secret' => encrypt('secret'),
            'two_factor_recovery_codes' => encrypt(json_encode(['code'])),
            'two_factor_confirmed_at' => now(),
        ]);

        // Act
        $this->resetPassword($user, 'new-password-456');

        // Assert
        $this->assertNotNull($user->fresh()->two_factor_secret);
        $this->assertNotNull($user->fresh()->two_factor_confirmed_at);
    }

    private function resetPassword(User $user, string $password): void
    {
        Notification::fake();
        $this->post('/forgot-password', ['email' => $user->email]);
        Notification::assertSentTo($user, ResetPassword::class, function (ResetPassword $notification) use ($user, $password): bool {
            $this->post('/reset-password', [
                'token' => $notification->token,
                'email' => $user->email,
                'password' => $password,
                'password_confirmation' => $password,
            ])->assertSessionHasNoErrors();

            return true;
        });
    }

    /**
     * @return TestResponse<Response>
     */
    private function callApiWithCookie(string $cookie, string $csrfToken): TestResponse
    {
        return $this->withCredentials()
            ->withCookie(Passport::cookie(), $cookie)
            ->withHeader('X-CSRF-TOKEN', $csrfToken)
            ->getJson('/api/v1/users/me');
    }

    /**
     * Each request below comes from a different browser: no cookies, cached user or session data carry over.
     */
    private function freshClient(): void
    {
        $this->defaultCookies = [];
        $this->defaultHeaders = [];
        // An API request switches the default guard to "api", a new request starts with "web" again
        $this->app['auth']->shouldUse('web');
        $this->app['auth']->forgetGuards();
        $this->app['session']->forgetDrivers();
        $this->app->forgetInstance('session.store');
    }
}
