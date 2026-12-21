<?php

declare(strict_types=1);

namespace App\Console\Commands\Assets;

use Illuminate\Console\Command;
use Illuminate\Support\Facades\Storage;
use RuntimeException;
use Symfony\Component\Finder\Finder;

class AssetsPublishCommand extends Command
{
    /**
     * The name and signature of the console command.
     *
     * @var string
     */
    protected $signature = 'assets:publish '.
        ' { --disk=assets : The filesystem disk to upload to }'.
        ' { --dry-run : List the files that would be uploaded without uploading them }';

    /**
     * The console command description.
     *
     * @var string
     */
    protected $description = 'Uploads the public files of this build to a folder named after the build, for a versioned ASSET_URL.';

    /**
     * Files in the build folder never change, since every release gets its own folder.
     */
    private const string CACHE_CONTROL = 'public, max-age=31536000, immutable';

    /**
     * Execute the console command.
     */
    public function handle(): int
    {
        $build = (string) config('app.build');
        if ($build === '' || $build === '0') {
            $this->error('APP_BUILD is not set, so there is no folder to upload the assets to.');

            return self::FAILURE;
        }

        $diskName = $this->option('disk');
        if (! is_string($diskName) || $diskName === '') {
            $this->error('The --disk option needs a disk name.');

            return self::FAILURE;
        }
        $dryRun = (bool) $this->option('dry-run');
        if ($dryRun) {
            $this->comment('Running in dry-run mode. Nothing will be uploaded.');
        }

        $disk = Storage::disk($diskName);
        $finder = Finder::create()
            ->files()
            ->in(public_path())
            ->ignoreDotFiles(true)
            ->exclude('storage')
            ->notName(['*.php', 'hot'])
            ->sortByName();

        $uploaded = 0;
        foreach ($finder as $file) {
            $path = $build.'/'.str_replace(DIRECTORY_SEPARATOR, '/', $file->getRelativePathname());
            $this->line('Upload '.$path, verbosity: 'v');
            $uploaded++;
            if ($dryRun) {
                continue;
            }

            $stream = fopen($file->getPathname(), 'rb');
            if ($stream === false) {
                throw new RuntimeException('Could not open '.$file->getPathname());
            }
            try {
                $disk->writeStream($path, $stream, ['CacheControl' => self::CACHE_CONTROL]);
            } finally {
                if (is_resource($stream)) {
                    fclose($stream);
                }
            }
        }

        $this->info(($dryRun ? 'Would upload ' : 'Uploaded ').$uploaded.' files to '.$build.'/ on disk '.$diskName.'.');

        return self::SUCCESS;
    }
}
