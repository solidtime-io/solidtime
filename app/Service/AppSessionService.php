<?php

declare(strict_types=1);

namespace App\Service;

use App\Models\Passport\AuthCode;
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

        // Authorization codes that were issued but not exchanged yet could otherwise still be exchanged for new tokens
        AuthCode::query()
            ->where('user_id', '=', $user->getKey())
            ->where('revoked', '=', false)
            ->update(['revoked' => true]);
    }

    /**
     * Revoke the API tokens (personal access tokens) of the given user, including their refresh tokens.
     */
    public function revokeApiTokens(User $user): void
    {
        $this->revokeTokens($user, true);
    }

    /**
     * End the browser sessions of the given user, except the one with the given id (e.g. the current one).
     *
     * The API token cookies that the web frontend uses to call the API are invalidated with every session driver, those
     * of the excepted browser included: it gets a new cookie with its next page load. The stored session records are
     * deleted, which is only possible with the database session driver. With other drivers the sessions are ended by
     * the AuthenticateSession middleware once the password hash changed.
     */
    public function endBrowserSessions(User $user, ?string $exceptSessionId = null): void
    {
        $this->invalidateApiTokenCookies($user);
        $this->deleteSessionRecords($user, $exceptSessionId);
    }

    private function deleteSessionRecords(User $user, ?string $exceptSessionId): void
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

    /**
     * Unlike OAuth tokens, API token cookies are not stored, so cookies issued before this point in time are rejected
     * instead (see PassportTokenGuard).
     */
    private function invalidateApiTokenCookies(User $user): void
    {
        // Stored with milliseconds, like the issue time in the cookies. The datetime cast would cut them off, so the
        // value is written as a string, which the cast parses again when it is read.
        $invalidatedAt = now()->format('Y-m-d H:i:s.v');
        User::query()->whereKey($user->getKey())->update(['sessions_invalidated_at' => $invalidatedAt]);
        $user->setRawAttributes(array_merge($user->getAttributes(), ['sessions_invalidated_at' => $invalidatedAt]));
        $user->syncOriginalAttribute('sessions_invalidated_at');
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
