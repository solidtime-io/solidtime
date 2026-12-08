<?php

declare(strict_types=1);

namespace App\Service;

use App\Models\Passport\RefreshToken;
use App\Models\Passport\Token;
use App\Models\User;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Query\Builder as QueryBuilder;
use Illuminate\Support\Facades\DB;

class AppSessionService
{
    /**
     * Revoke the OAuth tokens of apps (e.g. the desktop app) of the given user, including their refresh tokens.
     * Personal access tokens are not affected.
     */
    public function revokeAppSessions(User $user): void
    {
        $this->revokeTokens($user, false);
    }

    /**
     * End the browser sessions of the given user, except the one with the given id (e.g. the current one), by deleting
     * their stored records. Only possible with the database session driver: with other drivers the sessions are ended
     * by the AuthenticateSession middleware once the password hash changed.
     */
    public function endBrowserSessions(User $user, ?string $exceptSessionId = null): void
    {
        if (config('session.driver') !== 'database') {
            return;
        }

        DB::connection(config('session.connection'))
            ->table(config('session.table', 'sessions'))
            ->where('user_id', $user->getKey())
            ->when($exceptSessionId !== null, function (QueryBuilder $query) use ($exceptSessionId): void {
                $query->where('id', '!=', $exceptSessionId);
            })
            ->delete();
    }

    private function revokeTokens(User $user, bool $apiTokens): void
    {
        $tokenIds = Token::query()
            ->where('user_id', '=', $user->getKey())
            ->isApiToken($apiTokens)
            // A revoked access token can still have a usable refresh token, e.g. after an admin revoked the access token
            ->where(function (Builder $query): void {
                $query->where('revoked', '=', false)
                    ->orWhereHas('refreshToken', function (Builder $query): void {
                        $query->where('revoked', '=', false);
                    });
            })
            ->pluck('id');

        foreach ($tokenIds->chunk(1000) as $chunk) {
            Token::query()->whereIn('id', $chunk)->update(['revoked' => true]);
            RefreshToken::query()->whereIn('access_token_id', $chunk)->update(['revoked' => true]);
        }
    }
}
