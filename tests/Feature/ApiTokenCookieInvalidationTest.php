<?php

declare(strict_types=1);

namespace Tests\Feature;

use App\Auth\ApiTokenCookieFactory;
use App\Auth\PassportTokenGuard;
use App\Models\User;
use App\Service\AppSessionService;
use Firebase\JWT\JWT;
use Illuminate\Auth\Notifications\ResetPassword;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\Notification;
use Illuminate\Support\Facades\Route;
use Illuminate\Testing\TestResponse;
use Laravel\Passport\ApiTokenCookieFactory as PassportApiTokenCookieFactory;
use Laravel\Passport\ClientRepository;
use Laravel\Passport\Passport;
use PHPUnit\Framework\Attributes\CoversClass;
use Symfony\Component\HttpFoundation\Response;
use Tests\TestCaseWithDatabase;

#[CoversClass(ApiTokenCookieFactory::class)]
#[CoversClass(PassportTokenGuard::class)]
#[CoversClass(AppSessionService::class)]
class ApiTokenCookieInvalidationTest extends TestCaseWithDatabase
{
    public function test_api_token_cookie_factory_and_guard_are_replaced(): void
    {
        $this->assertInstanceOf(ApiTokenCookieFactory::class, app(PassportApiTokenCookieFactory::class));
        $this->assertInstanceOf(PassportTokenGuard::class, Auth::guard('api'));
    }

    public function test_web_frontend_receives_an_api_token_cookie_that_the_api_accepts(): void
    {
        // Arrange
        $user = User::factory()->create();
        $cookie = $this->actingAs($user)->get(route('dashboard'))->getCookie(Passport::cookie());
        $this->assertNotNull($cookie);
        $csrfToken = $this->app['session']->token();
        $this->freshClient();

        // Act
        $response = $this->callApiWithCookie($cookie->getValue(), $csrfToken);

        // Assert
        $response->assertOk();
        $response->assertJsonPath('data.id', $user->getKey());
    }

    public function test_api_rejects_cookies_issued_before_the_password_was_changed_and_accepts_newer_ones(): void
    {
        // Arrange
        $user = User::factory()->create();
        $oldCookie = $this->makeCookie($user);
        $this->travel(1)->seconds();

        // Act
        $this->actingAs($user)->put('/user/password', [
            'current_password' => 'password',
            'password' => 'new-password-456',
            'password_confirmation' => 'new-password-456',
        ])->assertSessionHasNoErrors();
        $newCookie = $this->makeCookie($user->fresh());
        $this->freshClient();

        // Assert
        $this->callApiWithCookie($oldCookie)->assertUnauthorized();
        $this->freshClient();
        $this->callApiWithCookie($newCookie)->assertOk();
    }

    public function test_api_rejects_cookies_issued_before_the_password_was_reset(): void
    {
        // Arrange
        $user = User::factory()->create();
        $oldCookie = $this->makeCookie($user);
        $this->travel(1)->seconds();

        // Act
        Notification::fake();
        $this->post('/forgot-password', ['email' => $user->email]);
        Notification::assertSentTo($user, ResetPassword::class, function (ResetPassword $notification) use ($user): bool {
            $this->post('/reset-password', [
                'token' => $notification->token,
                'email' => $user->email,
                'password' => 'new-password-456',
                'password_confirmation' => 'new-password-456',
            ])->assertSessionHasNoErrors();

            return true;
        });
        $this->freshClient();

        // Assert
        $this->callApiWithCookie($oldCookie)->assertUnauthorized();
    }

    public function test_api_rejects_cookies_issued_before_other_sessions_were_logged_out(): void
    {
        // Arrange
        $user = User::factory()->create();
        $oldCookie = $this->makeCookie($user);
        $this->travel(1)->seconds();

        // Act
        $this->actingAs($user)->delete('/user/other-browser-sessions', [
            'password' => 'password',
        ])->assertSessionHasNoErrors();
        $this->freshClient();

        // Assert
        $this->callApiWithCookie($oldCookie)->assertUnauthorized();
    }

    public function test_api_rejects_cookies_of_passwordless_users_issued_before_other_sessions_were_logged_out(): void
    {
        // Arrange
        config(['session.driver' => 'file']);
        $user = User::factory()->create(['password' => null]);
        $oldCookie = $this->makeCookie($user);
        $this->travel(1)->seconds();

        // Act: other browser sessions can't be ended with this session driver, API token cookies can
        $this->actingAs($user)->delete('/user/other-browser-sessions')->assertSessionHasErrors('password');
        $this->freshClient();

        // Assert
        $this->callApiWithCookie($oldCookie)->assertUnauthorized();
    }

    public function test_api_rejects_cookies_issued_earlier_in_the_same_second_and_accepts_later_ones(): void
    {
        // Arrange
        // Note: Close to the real time, since the JWT library checks the expiration against it
        $user = User::factory()->create();
        $second = Carbon::now()->startOfSecond();
        $this->travelTo($second->copy()->addMilliseconds(200));
        $earlierCookie = $this->makeCookie($user);
        $this->travelTo($second->copy()->addMilliseconds(800));

        // Act
        app(AppSessionService::class)->endBrowserSessions($user);
        $this->travelTo($second->copy()->addMilliseconds(900));
        $laterCookie = $this->makeCookie($user->fresh());
        $this->freshClient();
        $responseEarlier = $this->callApiWithCookie($earlierCookie);
        $this->freshClient();
        $responseLater = $this->callApiWithCookie($laterCookie);

        // Assert
        $responseEarlier->assertUnauthorized();
        $responseLater->assertOk();
    }

    public function test_api_rejects_cookies_from_a_request_that_was_running_when_the_sessions_were_invalidated(): void
    {
        // Arrange: the sessions are invalidated (e.g. by a password reset in another request) while a page is loading,
        // after its session was checked and before its API token cookie is created at the end of the request
        $user = User::factory()->create();
        Route::middleware(['web', 'auth:web'])->get('/test/page-loading-during-invalidation', function () use ($user) {
            $this->travel(5)->milliseconds();
            app(AppSessionService::class)->endBrowserSessions($user);
            $this->travel(5)->milliseconds();

            return response('ok');
        });

        // Act
        $cookie = $this->actingAs($user)->get('/test/page-loading-during-invalidation')->getCookie(Passport::cookie());
        $this->assertNotNull($cookie);
        $csrfToken = $this->app['session']->token();
        $this->freshClient();
        $response = $this->callApiWithCookie($cookie->getValue(), $csrfToken);

        // Assert
        $response->assertUnauthorized();
    }

    public function test_api_accepts_cookies_without_issue_time_until_the_sessions_are_invalidated(): void
    {
        // Arrange: cookies issued before the issue time was added to them
        $user = User::factory()->create();
        $legacyCookie = JWT::encode([
            'sub' => $user->getKey(),
            'csrf' => 'csrf-token',
            'exp' => now()->addHour()->getTimestamp(),
        ], Passport::tokenEncryptionKey(app('encrypter')), 'HS256');

        // Act
        $responseBefore = $this->callApiWithCookie($legacyCookie);
        app(AppSessionService::class)->endBrowserSessions($user);
        $this->freshClient();
        $responseAfter = $this->callApiWithCookie($legacyCookie);

        // Assert
        $responseBefore->assertOk();
        $responseAfter->assertUnauthorized();
    }

    public function test_invalidating_api_token_cookies_does_not_affect_bearer_tokens(): void
    {
        // Arrange
        $user = User::factory()->create();
        (new ClientRepository)->createPersonalAccessGrantClient('Test Personal Access Client');
        $accessToken = $user->createToken('Integration')->accessToken;
        $this->travel(1)->seconds();

        // Act
        app(AppSessionService::class)->endBrowserSessions($user);
        $this->freshClient();
        $response = $this->withHeader('Authorization', 'Bearer '.$accessToken)->getJson('/api/v1/users/me');

        // Assert
        $response->assertOk();
        $response->assertJsonPath('data.id', $user->getKey());
    }

    private function makeCookie(User $user): string
    {
        return app(PassportApiTokenCookieFactory::class)->make($user->getKey(), 'csrf-token')->getValue();
    }

    /**
     * @return TestResponse<Response>
     */
    private function callApiWithCookie(string $cookie, string $csrfToken = 'csrf-token'): TestResponse
    {
        return $this->withCredentials()
            ->withCookie(Passport::cookie(), $cookie)
            ->withHeader('X-CSRF-TOKEN', $csrfToken)
            ->getJson('/api/v1/users/me');
    }

    /**
     * The next request comes from a different client: no cookies, headers or cached users carry over.
     */
    private function freshClient(): void
    {
        $this->defaultCookies = [];
        $this->defaultHeaders = [];
        $this->app['auth']->forgetGuards();
    }
}
