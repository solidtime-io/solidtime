<?php

declare(strict_types=1);

namespace Tests\Unit\Service;

use App\Models\Passport\AuthCode;
use App\Models\Passport\Client;
use App\Models\Passport\RefreshToken;
use App\Models\Passport\Token;
use App\Models\User;
use App\Service\AppSessionService;
use PHPUnit\Framework\Attributes\CoversClass;
use Tests\TestCaseWithDatabase;

#[CoversClass(AppSessionService::class)]
class AppSessionServiceTest extends TestCaseWithDatabase
{
    public function test_revoke_app_sessions_revokes_app_tokens_and_refresh_tokens_of_the_user(): void
    {
        // Arrange
        $user = User::factory()->create();
        $otherUser = User::factory()->create();
        $desktopClient = Client::factory()->desktopClient()->create();
        $personalAccessClient = Client::factory()->personalAccessClient()->create();
        $desktopToken = Token::factory()->forUser($user)->forClient($desktopClient)->create([
            'expires_at' => now()->addDay(),
        ]);
        RefreshToken::query()->forceCreate([
            'id' => 'desktop-refresh-token',
            'access_token_id' => $desktopToken->id,
            'revoked' => false,
            'expires_at' => now()->addMonth(),
        ]);
        $personalAccessToken = Token::factory()->forUser($user)->forClient($personalAccessClient)->create([
            'expires_at' => now()->addDay(),
        ]);
        $otherUserToken = Token::factory()->forUser($otherUser)->forClient($desktopClient)->create([
            'expires_at' => now()->addDay(),
        ]);

        // Act
        app(AppSessionService::class)->revokeAppSessions($user);

        // Assert
        $this->assertTrue($desktopToken->fresh()->revoked);
        $this->assertTrue(RefreshToken::query()->findOrFail('desktop-refresh-token')->revoked);
        $this->assertFalse($personalAccessToken->fresh()->revoked);
        $this->assertFalse($otherUserToken->fresh()->revoked);
    }

    public function test_revoke_app_sessions_revokes_refresh_tokens_of_already_revoked_access_tokens(): void
    {
        // Arrange
        $user = User::factory()->create();
        $desktopClient = Client::factory()->desktopClient()->create();
        $revokedToken = Token::factory()->forUser($user)->forClient($desktopClient)->create([
            'revoked' => true,
            'expires_at' => now()->addDay(),
        ]);
        RefreshToken::query()->forceCreate([
            'id' => 'refresh-token-of-revoked-access-token',
            'access_token_id' => $revokedToken->id,
            'revoked' => false,
            'expires_at' => now()->addMonth(),
        ]);

        // Act
        app(AppSessionService::class)->revokeAppSessions($user);

        // Assert
        $this->assertTrue(RefreshToken::query()->findOrFail('refresh-token-of-revoked-access-token')->revoked);
    }

    public function test_revoke_app_sessions_revokes_unexchanged_auth_codes_of_the_user(): void
    {
        // Arrange
        $user = User::factory()->create();
        $otherUser = User::factory()->create();
        $desktopClient = Client::factory()->desktopClient()->create();
        foreach (['auth-code-of-user' => $user, 'auth-code-of-other-user' => $otherUser] as $id => $owner) {
            AuthCode::query()->forceCreate([
                'id' => $id,
                'user_id' => $owner->getKey(),
                'client_id' => $desktopClient->getKey(),
                'scopes' => '[]',
                'revoked' => false,
                'expires_at' => now()->addMinutes(10),
            ]);
        }

        // Act
        app(AppSessionService::class)->revokeAppSessions($user);

        // Assert
        $this->assertTrue(AuthCode::query()->findOrFail('auth-code-of-user')->revoked);
        $this->assertFalse(AuthCode::query()->findOrFail('auth-code-of-other-user')->revoked);
    }
}
