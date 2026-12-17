<?php

declare(strict_types=1);

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Run the migrations.
     */
    public function up(): void
    {
        Schema::table('imports', function (Blueprint $table): void {
            // Number of records (clients, projects, tasks, time entries, tags, users) created by the import,
            // 0 for failed imports. Used for the cumulative per-organization import limit, see config import.max_imported_records
            $table->integer('records_created')->default(0)->after('report');
        });

        // Backfill from the report of already completed imports
        DB::statement("
            UPDATE imports
            SET records_created = COALESCE((report->'clients'->>'created')::int, 0)
                + COALESCE((report->'projects'->>'created')::int, 0)
                + COALESCE((report->'tasks'->>'created')::int, 0)
                + COALESCE((report->'time_entries'->>'created')::int, 0)
                + COALESCE((report->'tags'->>'created')::int, 0)
                + COALESCE((report->'users'->>'created')::int, 0)
            WHERE report IS NOT NULL
        ");
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::table('imports', function (Blueprint $table): void {
            $table->dropColumn('records_created');
        });
    }
};
