<?php

declare(strict_types=1);

namespace Tests\Feature;

use App\Models\User;
use App\Providers\AuthServiceProvider;
use Illuminate\Support\Facades\Route;
use Laravel\Passport\Passport;
use Tests\TestCaseWithDatabase;

class RoutesRequireVerifiedEmailTest extends TestCaseWithDatabase
{
    public function test_unverified_user_can_not_refresh_the_api_cookie(): void
    {
        // Arrange
        $user = User::factory()->unverified()->create();

        // Act
        $response = $this->actingAs($user)->withHeader('X-CSRF-TOKEN', 'token')
            ->withSession(['_token' => 'token'])
            ->post('/oauth/token/refresh');

        // Assert
        $response->assertRedirect(route('verification.notice'));
        $this->assertNull($response->getCookie(Passport::cookie()));
    }

    public function test_verified_user_can_refresh_the_api_cookie(): void
    {
        // Arrange
        $user = User::factory()->create();

        // Act
        $response = $this->actingAs($user)->withHeader('X-CSRF-TOKEN', 'token')
            ->withSession(['_token' => 'token'])
            ->post('/oauth/token/refresh');

        // Assert
        $response->assertOk();
        $this->assertNotNull($response->getCookie(Passport::cookie()));
    }

    public function test_unverified_user_can_not_approve_an_oauth_client(): void
    {
        // Arrange
        $user = User::factory()->unverified()->create();

        // Act
        $response = $this->actingAs($user)->withHeader('X-CSRF-TOKEN', 'token')
            ->withSession(['_token' => 'token'])
            ->post('/oauth/authorize', ['auth_token' => 'irrelevant']);

        // Assert
        $response->assertRedirect(route('verification.notice'));
    }

    public function test_unverified_user_can_not_enable_two_factor_authentication(): void
    {
        // Arrange
        $user = User::factory()->unverified()->create();

        // Act
        $response = $this->actingAs($user)->withSession(['auth.password_confirmed_at' => time()])
            ->post('/user/two-factor-authentication');

        // Assert
        $response->assertRedirect(route('verification.notice'));
        $this->assertNull($user->fresh()->two_factor_secret);
    }

    public function test_verified_user_can_enable_two_factor_authentication(): void
    {
        // Arrange
        $user = User::factory()->create();

        // Act
        $response = $this->actingAs($user)->withSession(['auth.password_confirmed_at' => time()])
            ->post('/user/two-factor-authentication');

        // Assert
        $response->assertSessionHasNoErrors();
        $this->assertNotNull($user->fresh()->two_factor_secret);
    }

    public function test_verified_middleware_runs_after_authentication_on_all_listed_routes(): void
    {
        foreach (AuthServiceProvider::ROUTES_REQUIRING_VERIFIED_EMAIL as $routeName) {
            $route = Route::getRoutes()->getByName($routeName);
            $this->assertNotNull($route, $routeName.' does not exist');
            $middleware = $route->gatherMiddleware();

            $this->assertContains('verified', $middleware);
            $this->assertGreaterThan(array_search('auth:web', $middleware, true), array_search('verified', $middleware, true));
        }
    }
}
