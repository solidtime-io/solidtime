<?php

declare(strict_types=1);

namespace App\Providers;

use App\Http\Controllers\Web\FaviconController;
use App\Http\Controllers\Web\HealthCheckController;
use App\Http\Controllers\Web\RobotsTxtController;
use App\Http\Controllers\Web\WebManifestController;
use Illuminate\Cache\RateLimiting\Limit;
use Illuminate\Foundation\Support\Providers\RouteServiceProvider as ServiceProvider;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\RateLimiter;
use Illuminate\Support\Facades\Route;

class RouteServiceProvider extends ServiceProvider
{
    /**
     * The path to your application's "home" route.
     *
     * Typically, users are redirected here after authentication.
     *
     * @var string
     */
    public const HOME = '/dashboard';

    /**
     * Define your route model bindings, pattern filters, and other route configuration.
     */
    public function boot(): void
    {
        RateLimiter::for('api', function (Request $request) {
            if (! $this->app->isProduction()) {
                return Limit::none();
            }

            return $request->user()
                ? Limit::perMinute(config('app.api_rate_limit_authenticated_per_minute'))->by($request->user()->id)
                : Limit::perMinute(config('app.api_rate_limit_guest_per_minute'))->by($request->ip());
        });

        $this->routes(function (): void {
            Route::middleware('health-check')
                ->group(function (): void {
                    Route::get('health-check/up', [HealthCheckController::class, 'up']);
                    Route::get('health-check/debug', [HealthCheckController::class, 'debug']);
                });

            // No middleware group (no session), browsers fetch the manifest without cookies and crawlers fetch robots.txt
            Route::get('favicon.ico', [FaviconController::class, 'show'])->name('favicon');
            Route::get('site.webmanifest', [WebManifestController::class, 'show'])->name('web-manifest');
            Route::get('robots.txt', [RobotsTxtController::class, 'show'])->name('robots-txt');

            Route::middleware('api')
                ->prefix('api')
                ->name('api.')
                ->group(base_path('routes/api.php'));

            Route::middleware('web')
                ->group(base_path('routes/web.php'));
        });
    }
}
