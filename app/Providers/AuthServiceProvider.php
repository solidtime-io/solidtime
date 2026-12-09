<?php

declare(strict_types=1);

namespace App\Providers;

use App\Auth\ActiveUserProvider;
use App\Auth\ApiTokenCookieFactory;
use App\Auth\PassportTokenGuard;
use App\Models\Passport\AuthCode;
use App\Models\Passport\Client;
use App\Models\Passport\RefreshToken;
use App\Models\Passport\Token;
use Illuminate\Auth\AuthenticationException;
use Illuminate\Auth\AuthManager;
use Illuminate\Contracts\Foundation\Application;
use Illuminate\Foundation\Support\Providers\AuthServiceProvider as ServiceProvider;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\Route;
use Laravel\Passport\ApiTokenCookieFactory as PassportApiTokenCookieFactory;
use Laravel\Passport\ClientRepository;
use Laravel\Passport\Passport;
use Laravel\Passport\PassportUserProvider;
use League\OAuth2\Server\ResourceServer;

class AuthServiceProvider extends ServiceProvider
{
    /**
     * Routes of Passport and Fortify that only users with a verified email may use.
     *
     * @var list<string>
     */
    public const array ROUTES_REQUIRING_VERIFIED_EMAIL = [
        'passport.authorizations.approve',
        'passport.token.refresh',
        'two-factor.enable',
        'two-factor.confirm',
        'two-factor.disable',
        'two-factor.qr-code',
        'two-factor.secret-key',
        'two-factor.recovery-codes',
        'two-factor.regenerate-recovery-codes',
    ];

    /**
     * The model to policy mappings for the application.
     *
     * @var array<class-string, class-string>
     */
    protected $policies = [
    ];

    public function register(): void
    {
        parent::register();

        // The device authorization grant is not used and has no views. Passport registers its routes
        // while booting, so the grant has to be disabled before that, during registration.
        Passport::$deviceCodeGrantEnabled = false;

        // The API token cookie contains the time it was issued, see PassportTokenGuard
        $this->app->bind(PassportApiTokenCookieFactory::class, ApiTokenCookieFactory::class);
    }

    /**
     * Register any authentication / authorization services.
     */
    public function boot(): void
    {
        // Replaces the built-in eloquent user provider, so that no authentication flow can
        // resolve a placeholder user. The driver name is kept, because Passport recognizes
        // only providers that are configured with the driver "eloquent".
        Auth::provider('eloquent', function (Application $app, array $config): ActiveUserProvider {
            return new ActiveUserProvider($app->make('hash'), $config['model']);
        });

        // Passport's authorization endpoint prompts guests to log in by throwing an
        // AuthenticationException without a redirect target. Since Laravel 13 such an
        // exception renders as an empty 401 instead of falling back to the login route.
        AuthenticationException::redirectUsing(fn (): string => route('login'));

        // Replaces Passport's guard driver, so that API token cookies issued before the user's sessions were
        // invalidated are rejected. This mirrors PassportServiceProvider::registerGuard() and makeGuard(), and
        // runs after them, because callbacks run in the order they were registered.
        Auth::resolved(function (AuthManager $auth): void {
            $auth->extend('passport', function (Application $app, string $name, array $config): PassportTokenGuard {
                /** @var array{provider: string} $config */
                $guard = new PassportTokenGuard(
                    $app->make(ResourceServer::class),
                    new PassportUserProvider(Auth::createUserProvider($config['provider']), $config['provider']),
                    $app->make(ClientRepository::class),
                    $app->make('encrypter'),
                    $app->make('request'),
                );
                $app->refresh('request', $guard, 'setRequest');

                return $guard;
            });
        });
        // Unverified users may not approve OAuth clients, refresh the API cookie or manage
        // two-factor authentication. An unverified account may have been registered by someone
        // else with the owner's address: its tokens and API cookie would start working as soon as
        // the owner claims and verifies the account, and its two-factor authentication would lock
        // the owner out. Passport and Fortify register these routes while booting, before this
        // provider boots.
        // This has to stay in boot(): `php artisan route:cache` (part of `optimize`, which the
        // production container runs) boots the app and then writes the routes to the cache, so
        // the middleware added here is stored with them. With cached routes, Passport and Fortify
        // register nothing and the routes come from the cache, where changes made here at runtime
        // would be lost. Moved to register(), the routes would not exist yet; moved to request
        // time (e.g. a middleware), cached routes would not get it.
        if (! $this->app->routesAreCached()) {
            // Fortify names its routes after adding them, so the name lookup is not up to date yet
            $routes = Route::getRoutes();
            $routes->refreshNameLookups();
            foreach (self::ROUTES_REQUIRING_VERIFIED_EMAIL as $routeName) {
                $routes->getByName($routeName)?->middleware('verified');
            }
        }

        // define scopes for passport tokens
        Passport::tokensCan([
            'create' => 'Create resources',
            'read' => 'Read Resources',
            'update' => 'Update Resources',
            'delete' => 'Delete Resources',
        ]);

        // default scope for passport tokens
        Passport::setDefaultScope([
            // 'create',
            'read',
            // 'update',
            // 'delete',
        ]);

        Passport::useTokenModel(Token::class);
        Passport::useRefreshTokenModel(RefreshToken::class);
        Passport::useAuthCodeModel(AuthCode::class);
        Passport::useClientModel(Client::class);

        Passport::authorizationView('auth.oauth.authorize');

        // Passport::tokensExpireIn(now()->addDays(15));
        // Passport::refreshTokensExpireIn(now()->addDays(30));
        Passport::personalAccessTokensExpireIn(now()->addMonths(12));
    }
}
