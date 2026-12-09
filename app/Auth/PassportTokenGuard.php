<?php

declare(strict_types=1);

namespace App\Auth;

use App\Models\User;
use Exception;
use Illuminate\Contracts\Auth\Authenticatable;
use Laravel\Passport\Guards\TokenGuard;
use Laravel\Passport\TransientToken;
use Override;

/**
 * Passport token guard that rejects API token cookies issued before the user's sessions were invalidated
 * (see {@see User::$sessions_invalidated_at}). Bearer tokens are not affected, they are revoked separately.
 */
class PassportTokenGuard extends TokenGuard
{
    #[Override]
    protected function authenticateViaCookie(): ?Authenticatable
    {
        if (! $token = $this->getTokenViaCookie()) {
            return null;
        }

        try {
            $user = $this->provider->retrieveById($token['sub']);
        } catch (Exception) {
            return null;
        }

        if (! $user instanceof User) {
            return null;
        }

        // Cookies issued before the issue time was added have none, they are treated as issued at the start of time
        $issuedAt = $token[ApiTokenCookieFactory::ISSUED_AT_CLAIM] ?? null;
        $issuedAt = is_int($issuedAt) ? $issuedAt : 0;
        if ($user->sessions_invalidated_at !== null && $issuedAt < $user->sessions_invalidated_at->getTimestampMs()) {
            return null;
        }

        return $user->withAccessToken(new TransientToken);
    }
}
