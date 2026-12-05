<?php

declare(strict_types=1);

namespace Tests\Unit\Endpoint\Web;

use App\Enums\Role;
use App\Http\Controllers\Web\DashboardController;
use App\Models\Organization;
use App\Models\User;
use Illuminate\Support\Facades\Auth;
use Inertia\Testing\AssertableInertia as Assert;
use PHPUnit\Framework\Attributes\CoversClass;

#[CoversClass(DashboardController::class)]
class DashboardEndpointTest extends EndpointTestAbstract
{
    public function test_showing_dashboard_succeeds_for_empty_user(): void
    {
        // Arrange
        $user = User::factory()->withPersonalOrganization()->create();
        $this->actingAs($user);

        // Act
        $response = $this->get('/dashboard');

        // Assert
        $response->assertSuccessful();
    }

    public function test_remember_me_cookie_signs_in_a_passwordless_user(): void
    {
        // Arrange
        $user = User::factory()->withPersonalOrganization()->create(['password' => null]);
        $guard = Auth::guard('web');
        $recaller = $user->getKey().'|'.$user->getRememberToken().'|'.$guard->hashPasswordForCookie($user->getAuthPassword());

        // Act
        $this->withCookie($guard->getRecallerName(), $recaller)->get('/dashboard');

        // Assert
        $this->assertAuthenticatedAs($user);
    }

    public function test_showing_dashboard_succeeds_for_user_with_employee_role(): void
    {
        // Arrange
        $organization = Organization::factory()->create();
        $user = User::factory()->forCurrentOrganization($organization)->create();
        $organization->users()->attach($user, ['role' => Role::Employee->value]);
        $this->actingAs($user);

        // Act
        $response = $this->get('/dashboard');

        // Assert
        $response->assertSuccessful();
    }
}
