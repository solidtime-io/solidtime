<?php

declare(strict_types=1);

namespace Tests\Feature;

use App\Models\User;
use Illuminate\Session\Middleware\AuthenticateSession;
use Illuminate\Support\Facades\Hash;
use PHPUnit\Framework\Attributes\CoversClass;
use Tests\TestCaseWithDatabase;

#[CoversClass(AuthenticateSession::class)]
class StaleCredentialsAfterPasswordResetTest extends TestCaseWithDatabase
{
    public function test_a_session_from_before_a_password_change_is_logged_out_on_routes_outside_the_main_group(): void
    {
        // Arrange: the attacker registers and logs in, but never visits a page afterwards
        $user = User::factory()->unverified()->create();
        $this->post('/login', ['email' => $user->email, 'password' => 'password'])->assertSessionHasNoErrors();
        $this->assertAuthenticatedAs($user);
        $sessionId = $this->app['session']->getId();
        $user->forceFill(['password' => Hash::make('victim-password-456')])->save();
        // A later request starts with no cached user, only the session cookie
        $this->app['auth']->forgetGuards();

        // Act
        $response = $this->withCookie(config('session.cookie'), $sessionId)->get('/email/verify');

        // Assert
        $response->assertRedirect(route('login'));
        $this->assertGuest();
    }

    public function test_a_session_stays_logged_in_while_the_password_is_unchanged(): void
    {
        // Arrange
        $user = User::factory()->unverified()->create();
        $this->post('/login', ['email' => $user->email, 'password' => 'password'])->assertSessionHasNoErrors();
        $sessionId = $this->app['session']->getId();
        $this->app['auth']->forgetGuards();

        // Act
        $response = $this->withCookie(config('session.cookie'), $sessionId)->get('/email/verify');

        // Assert
        $response->assertOk();
        $this->assertAuthenticatedAs($user);
    }
}
