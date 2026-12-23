<?php

declare(strict_types=1);

namespace Tests\Unit\Middleware;

use App\Http\Middleware\PreventRequestsDuringMaintenance;
use PHPUnit\Framework\Attributes\CoversClass;
use Tests\TestCase;

#[CoversClass(PreventRequestsDuringMaintenance::class)]
class PreventRequestsDuringMaintenanceMiddlewareTest extends TestCase
{
    protected function setUp(): void
    {
        parent::setUp();

        // Note: The array driver keeps the maintenance mode out of the storage folder of the local installation
        config(['app.maintenance.driver' => 'array']);
    }

    public function test_only_the_up_health_check_is_reachable_during_maintenance(): void
    {
        // Arrange
        $this->app->maintenanceMode()->activate(['status' => 503]);

        // Act
        $upResponse = $this->get('health-check/up');
        $debugResponse = $this->get('health-check/debug');

        // Assert
        $upResponse->assertSuccessful();
        $debugResponse->assertServiceUnavailable();
    }

    public function test_requests_pass_when_maintenance_mode_is_not_active(): void
    {
        // Act
        $response = $this->get('/login');

        // Assert
        $response->assertSuccessful();
    }
}
