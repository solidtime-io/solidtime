<?php

declare(strict_types=1);

namespace Tests\Feature;

use App\Models\Passport\Client;
use App\Models\Passport\Token;
use App\Models\User;
use App\Service\AuthenticationContract;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Mockery\MockInterface;
use Tests\TestCase;

class UpdatePasswordTest extends TestCase
{
    use RefreshDatabase;

    public function test_password_can_be_updated(): void
    {
        $this->actingAs($user = User::factory()->create());

        $response = $this->put('/user/password', [
            'current_password' => 'password',
            'password' => 'new-password',
            'password_confirmation' => 'new-password',
        ]);

        $this->assertTrue(Hash::check('new-password', $user->fresh()->password));
    }

    public function test_updating_password_keeps_app_tokens_and_api_tokens(): void
    {
        $this->actingAs($user = User::factory()->create());
        $desktopToken = Token::factory()->forUser($user)->forClient(Client::factory()->desktopClient()->create())->create([
            'expires_at' => now()->addDay(),
        ]);
        $apiToken = Token::factory()->forUser($user)->forClient(Client::factory()->personalAccessClient()->create())->create([
            'expires_at' => now()->addDay(),
        ]);

        $response = $this->put('/user/password', [
            'current_password' => 'password',
            'password' => 'new-password',
            'password_confirmation' => 'new-password',
        ]);

        $response->assertSessionHasNoErrors();
        $this->assertFalse($desktopToken->fresh()->revoked);
        $this->assertFalse($apiToken->fresh()->revoked);
    }

    public function test_updating_password_deletes_the_other_stored_browser_sessions_of_the_user_but_keeps_the_current_one(): void
    {
        config(['session.driver' => 'database']);
        $user = User::factory()->create();
        $otherUser = User::factory()->create();
        foreach (['other-session-of-user' => $user, 'session-of-other-user' => $otherUser] as $id => $owner) {
            DB::table('sessions')->insert([
                'id' => $id,
                'user_id' => $owner->getKey(),
                'ip_address' => '192.0.2.10',
                'user_agent' => '',
                'payload' => '',
                'last_activity' => now()->timestamp,
            ]);
        }

        $response = $this->actingAs($user)->put('/user/password', [
            'current_password' => 'password',
            'password' => 'new-password',
            'password_confirmation' => 'new-password',
        ]);

        $response->assertSessionHasNoErrors();
        $this->assertDatabaseMissing('sessions', ['id' => 'other-session-of-user']);
        $this->assertDatabaseHas('sessions', ['id' => 'session-of-other-user']);
        $this->assertDatabaseHas('sessions', ['id' => $this->app['session']->getId(), 'user_id' => $user->getKey()]);
    }

    public function test_updating_password_keeps_the_current_browser_logged_in(): void
    {
        $user = User::factory()->create();
        $this->actingAs($user)->put('/user/password', [
            'current_password' => 'password',
            'password' => 'new-password',
            'password_confirmation' => 'new-password',
        ])->assertSessionHasNoErrors();

        $response = $this->get(route('dashboard'));

        $response->assertOk();
        $this->assertAuthenticatedAs($user);
    }

    public function test_browser_sessions_are_not_deleted_if_current_password_is_incorrect(): void
    {
        config(['session.driver' => 'database']);
        $user = User::factory()->create();
        DB::table('sessions')->insert([
            'id' => 'other-session-of-user',
            'user_id' => $user->getKey(),
            'ip_address' => '192.0.2.10',
            'user_agent' => '',
            'payload' => '',
            'last_activity' => now()->timestamp,
        ]);

        $response = $this->actingAs($user)->put('/user/password', [
            'current_password' => 'wrong-password',
            'password' => 'new-password',
            'password_confirmation' => 'new-password',
        ]);

        $response->assertSessionHasErrors();
        $this->assertDatabaseHas('sessions', ['id' => 'other-session-of-user']);
    }

    public function test_current_password_must_be_correct(): void
    {
        $this->actingAs($user = User::factory()->create());

        $response = $this->put('/user/password', [
            'current_password' => 'wrong-password',
            'password' => 'new-password',
            'password_confirmation' => 'new-password',
        ]);

        $response->assertSessionHasErrors();

        $this->assertTrue(Hash::check('password', $user->fresh()->password));
    }

    public function test_new_passwords_must_match(): void
    {
        $this->actingAs($user = User::factory()->create());

        $response = $this->put('/user/password', [
            'current_password' => 'password',
            'password' => 'new-password',
            'password_confirmation' => 'wrong-password',
        ]);

        $response->assertSessionHasErrors();

        $this->assertTrue(Hash::check('password', $user->fresh()->password));
    }

    public function test_password_cannot_be_updated_by_users_who_may_not_log_in_with_it(): void
    {
        // Arrange
        $user = User::factory()->create();
        $this->partialMock(AuthenticationContract::class, function (MockInterface $mock): void {
            $mock->shouldReceive('isPasswordLoginAllowed')->andReturn(false);
        });

        // Act
        $response = $this->actingAs($user)->put('/user/password', [
            'current_password' => 'password',
            'password' => 'new-password',
            'password_confirmation' => 'new-password',
        ]);

        // Assert
        $response->assertSessionHasErrorsIn('updatePassword', ['current_password']);
        $this->assertTrue(Hash::check('password', $user->fresh()->password));
    }

    public function test_password_cannot_be_set_by_users_without_a_password(): void
    {
        // Arrange
        $user = User::factory()->create(['password' => null]);

        // Act
        $response = $this->actingAs($user)->put('/user/password', [
            'current_password' => '',
            'password' => 'new-password',
            'password_confirmation' => 'new-password',
        ]);

        // Assert
        $response->assertSessionHasErrorsIn('updatePassword', ['current_password']);
        $this->assertNull($user->fresh()->password);
    }
}
