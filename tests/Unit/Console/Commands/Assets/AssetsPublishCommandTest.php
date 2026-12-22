<?php

declare(strict_types=1);

namespace Tests\Unit\Console\Commands\Assets;

use App\Console\Commands\Assets\AssetsPublishCommand;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\File;
use Illuminate\Support\Facades\Storage;
use PHPUnit\Framework\Attributes\CoversClass;
use Tests\TestCase;

#[CoversClass(AssetsPublishCommand::class)]
class AssetsPublishCommandTest extends TestCase
{
    private string $publicPath;

    protected function setUp(): void
    {
        parent::setUp();
        $this->publicPath = sys_get_temp_dir().'/assets-publish-test-'.uniqid();
        File::ensureDirectoryExists($this->publicPath.'/build/assets');
        File::ensureDirectoryExists($this->publicPath.'/images');
        File::ensureDirectoryExists($this->publicPath.'/storage');
        File::put($this->publicPath.'/build/manifest.json', '{}');
        File::put($this->publicPath.'/build/assets/app-abc.js', 'console.log(1);');
        File::put($this->publicPath.'/images/logo.png', 'png');
        File::put($this->publicPath.'/index.php', '<?php');
        File::put($this->publicPath.'/frankenphp-worker.php', '<?php');
        File::put($this->publicPath.'/hot', 'http://localhost:5173');
        File::put($this->publicPath.'/.htaccess', 'deny');
        File::put($this->publicPath.'/storage/avatar.png', 'user upload');
        $this->app->usePublicPath($this->publicPath);
        Storage::fake('assets');
    }

    protected function tearDown(): void
    {
        File::deleteDirectory($this->publicPath);
        parent::tearDown();
    }

    public function test_uploads_public_files_into_a_folder_named_after_the_build(): void
    {
        // Arrange
        config(['app.build' => 'abc12345']);

        // Act
        $exitCode = $this->withoutMockingConsoleOutput()->artisan('assets:publish');

        // Assert
        $this->assertSame(Command::SUCCESS, $exitCode);
        $this->assertStringContainsString('Uploaded 3 files to abc12345/ on disk assets.', Artisan::output());
        Storage::disk('assets')->assertExists([
            'abc12345/build/manifest.json',
            'abc12345/build/assets/app-abc.js',
            'abc12345/images/logo.png',
        ]);
        $this->assertSame('console.log(1);', Storage::disk('assets')->get('abc12345/build/assets/app-abc.js'));
    }

    public function test_skips_php_files_dot_files_the_vite_hot_file_and_the_storage_link(): void
    {
        // Arrange
        config(['app.build' => 'abc12345']);

        // Act
        $exitCode = $this->withoutMockingConsoleOutput()->artisan('assets:publish');

        // Assert
        $this->assertSame(Command::SUCCESS, $exitCode);
        Storage::disk('assets')->assertMissing([
            'abc12345/index.php',
            'abc12345/frankenphp-worker.php',
            'abc12345/hot',
            'abc12345/.htaccess',
            'abc12345/storage/avatar.png',
        ]);
    }

    public function test_dry_run_uploads_nothing(): void
    {
        // Arrange
        config(['app.build' => 'abc12345']);

        // Act
        $exitCode = $this->withoutMockingConsoleOutput()->artisan('assets:publish', ['--dry-run' => true]);

        // Assert
        $this->assertSame(Command::SUCCESS, $exitCode);
        $this->assertStringContainsString('Would upload 3 files to abc12345/ on disk assets.', Artisan::output());
        $this->assertSame([], Storage::disk('assets')->allFiles());
    }

    public function test_fails_without_a_build(): void
    {
        // Arrange
        config(['app.build' => '0']);

        // Act
        $exitCode = $this->withoutMockingConsoleOutput()->artisan('assets:publish');

        // Assert
        $this->assertSame(Command::FAILURE, $exitCode);
        $this->assertStringContainsString('APP_BUILD is not set', Artisan::output());
        $this->assertSame([], Storage::disk('assets')->allFiles());
    }

    public function test_fails_with_an_empty_disk_option(): void
    {
        // Arrange
        config(['app.build' => 'abc12345']);

        // Act
        $exitCode = $this->withoutMockingConsoleOutput()->artisan('assets:publish', ['--disk' => '']);

        // Assert
        $this->assertSame(Command::FAILURE, $exitCode);
        $this->assertStringContainsString('The --disk option needs a disk name.', Artisan::output());
        $this->assertSame([], Storage::disk('assets')->allFiles());
    }
}
