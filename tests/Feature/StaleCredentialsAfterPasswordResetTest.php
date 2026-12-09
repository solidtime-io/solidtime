<?php

declare(strict_types=1);

namespace Tests\Feature;

use App\Actions\Fortify\ResetUserPassword;
use App\Models\Passport\AuthCode;
use App\Models\Passport\Client;
use App\Models\Passport\Token;
use App\Models\User;
use Illuminate\Auth\Notifications\ResetPassword;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Notification;
use PHPUnit\Framework\Attributes\CoversClass;
use Tests\TestCaseWithDatabase;

/**
 * Pre-account hijacking: an attacker registers the victim's address, the victim
 * claims it via password reset, and nothing the attacker held may keep working.
 */
#[CoversClass(ResetUserPassword::class)]
class StaleCredentialsAfterPasswordResetTest extends TestCaseWithDatabase
{
    public function test_password_reset_of_a_never_verified_user_deletes_the_sessions_and_revokes_app_logins_and_api_tokens(): void
    {
        // Arrange
        config(['session.driver' => 'database']);
        $user = User::factory()->unverified()->create();
        $otherUser = User::factory()->create();
        $desktopClient = Client::factory()->desktopClient()->create();
        $personalAccessClient = Client::factory()->personalAccessClient()->create();
        $appToken = Token::factory()->forClient($desktopClient)->forUser($user)->create(['revoked' => false]);
        $apiToken = Token::factory()->forClient($personalAccessClient)->forUser($user)->create(['revoked' => false]);
        $otherToken = Token::factory()->forClient($desktopClient)->forUser($otherUser)->create(['revoked' => false]);
        AuthCode::query()->forceCreate([
            'id' => 'attacker-auth-code',
            'user_id' => $user->getKey(),
            'client_id' => $desktopClient->getKey(),
            'scopes' => '[]',
            'revoked' => false,
            'expires_at' => now()->addMinutes(10),
        ]);
        DB::table('sessions')->insert([
            ['id' => 'attacker-session', 'user_id' => $user->getKey(), 'ip_address' => null, 'user_agent' => '', 'payload' => '', 'last_activity' => now()->timestamp],
            ['id' => 'other-user-session', 'user_id' => $otherUser->getKey(), 'ip_address' => null, 'user_agent' => '', 'payload' => '', 'last_activity' => now()->timestamp],
        ]);

        // Act
        $this->resetPassword($user, 'victim-password-456');

        // Assert
        $this->assertDatabaseMissing('sessions', ['id' => 'attacker-session']);
        $this->assertDatabaseHas('sessions', ['id' => 'other-user-session']);
        $this->assertTrue($appToken->fresh()->revoked);
        $this->assertTrue($apiToken->fresh()->revoked);
        $this->assertTrue(AuthCode::query()->findOrFail('attacker-auth-code')->revoked);
        $this->assertFalse($otherToken->fresh()->revoked);
    }

    public function test_password_reset_of_a_never_verified_user_revokes_refresh_tokens_of_already_revoked_access_tokens(): void
    {
        // Arrange
        $user = User::factory()->unverified()->create();
        $otherUser = User::factory()->create();
        $client = Client::factory()->apiClient()->create();
        $revokedToken = Token::factory()->forClient($client)->forUser($user)->create(['revoked' => true]);
        $otherToken = Token::factory()->forClient($client)->forUser($otherUser)->create(['revoked' => true]);
        DB::table('oauth_refresh_tokens')->insert([
            ['id' => 'refresh-token', 'access_token_id' => $revokedToken->getKey(), 'revoked' => false, 'expires_at' => now()->addMonth()],
            ['id' => 'other-refresh-token', 'access_token_id' => $otherToken->getKey(), 'revoked' => false, 'expires_at' => now()->addMonth()],
        ]);

        // Act
        $this->resetPassword($user, 'new-password-456');

        // Assert
        $this->assertDatabaseHas('oauth_refresh_tokens', ['id' => 'refresh-token', 'revoked' => true]);
        $this->assertDatabaseHas('oauth_refresh_tokens', ['id' => 'other-refresh-token', 'revoked' => false]);
    }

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
}
