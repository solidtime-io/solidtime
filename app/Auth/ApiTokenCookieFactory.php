<?php

declare(strict_types=1);

namespace App\Auth;

use Firebase\JWT\JWT;
use Laravel\Passport\ApiTokenCookieFactory as PassportApiTokenCookieFactory;
use Laravel\Passport\Passport;
use Override;

/**
 * Creates the API token cookie that the web frontend uses to call the API.
 *
 * Passport's cookie only contains the user id, the CSRF token and an expiration date. This factory
 * also adds the time the cookie was issued, so that {@see PassportTokenGuard} can reject cookies
 * that were issued before the user logged out their other sessions.
 */
class ApiTokenCookieFactory extends PassportApiTokenCookieFactory
{
    /**
     * Issue time as a Unix timestamp in milliseconds, so a cookie issued just before the sessions were invalidated is
     * rejected, even within the same second.
     *
     * Not the registered "iat" claim: the JWT library rejects tokens with an "iat" in the future, which a small
     * clock difference between servers would cause.
     */
    public const string ISSUED_AT_CLAIM = 'issued_at_ms';

    #[Override]
    protected function createToken(string|int $userId, string $csrfToken, int $expiration): string
    {
        return JWT::encode([
            'sub' => $userId,
            'csrf' => $csrfToken,
            self::ISSUED_AT_CLAIM => now()->getTimestampMs(),
            'exp' => $expiration,
        ], Passport::tokenEncryptionKey($this->encrypter), 'HS256');
    }
}
