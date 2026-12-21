<?php

declare(strict_types=1);

return [

    /*
    |--------------------------------------------------------------------------
    | Default Filesystem Disk
    |--------------------------------------------------------------------------
    |
    | Here you may specify the default filesystem disk that should be used
    | by the framework. The "local" disk, as well as a variety of cloud
    | based disks are available to your application for file storage.
    |
    */

    'default' => env('FILESYSTEM_DISK', 'local'),

    'public' => env('PUBLIC_FILESYSTEM_DISK', 'public'),

    'private' => env('FILESYSTEM_DISK', 'local'),

    /*
    |--------------------------------------------------------------------------
    | Filesystem Disks
    |--------------------------------------------------------------------------
    |
    | Below you may configure as many filesystem disks as necessary, and you
    | may even configure multiple disks for the same driver. Examples for
    | most supported storage drivers are configured here for reference.
    |
    | Supported drivers: "local", "ftp", "sftp", "s3"
    |
    */

    'disks' => [

        'local' => [
            'driver' => 'local',
            'root' => storage_path('app'),
            'serve' => true,
            'throw' => true,
            'report' => false,
        ],

        'public' => [
            'driver' => 'local',
            'root' => storage_path('app/public'),
            'url' => rtrim(env('APP_URL', 'http://localhost'), '/').'/storage',
            'visibility' => 'public',
            'throw' => true,
            'report' => false,
        ],

        's3' => [
            'driver' => 's3',
            'key' => env('S3_ACCESS_KEY_ID'),
            'secret' => env('S3_SECRET_ACCESS_KEY'),
            'region' => env('S3_REGION'),
            'bucket' => env('S3_BUCKET'),
            'url' => env('S3_URL'),
            'temporary_url' => env('S3_URL'),
            'endpoint' => env('S3_ENDPOINT'),
            'use_path_style_endpoint' => env('S3_USE_PATH_STYLE_ENDPOINT', false),
            'throw' => true,
            'report' => false,
        ],

        // Public files of each release, uploaded by `php artisan assets:publish` and served through ASSET_URL.
        'assets' => [
            'driver' => 's3',
            'key' => env('ASSETS_S3_ACCESS_KEY_ID', env('S3_ACCESS_KEY_ID')),
            'secret' => env('ASSETS_S3_SECRET_ACCESS_KEY', env('S3_SECRET_ACCESS_KEY')),
            'region' => env('ASSETS_S3_REGION', env('S3_REGION')),
            'bucket' => env('ASSETS_S3_BUCKET'),
            'endpoint' => env('ASSETS_S3_ENDPOINT', env('S3_ENDPOINT')),
            'use_path_style_endpoint' => env('ASSETS_S3_USE_PATH_STYLE_ENDPOINT', env('S3_USE_PATH_STYLE_ENDPOINT', false)),
            'visibility' => env('ASSETS_S3_VISIBILITY', 'public'),
            'throw' => true,
            'report' => false,
        ],

        'testfiles' => [
            'driver' => 'local',
            'root' => resource_path('testfiles'),
            'throw' => true,
        ],

    ],

    /*
    |--------------------------------------------------------------------------
    | Symbolic Links
    |--------------------------------------------------------------------------
    |
    | Here you may configure the symbolic links that will be created when the
    | `storage:link` Artisan command is executed. The array keys should be
    | the locations of the links and the values should be their targets.
    |
    */

    'links' => [
        public_path('storage') => storage_path('app/public'),
    ],

];
