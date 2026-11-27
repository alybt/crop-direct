<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Str;

return new class extends Migration
{
    public function up(): void
    {
        // MySQL commits schema changes separately, so a failed backfill can be retried.
        $missingColumns = array_filter(
            ['first_name', 'last_name'],
            fn (string $column): bool => !Schema::hasColumn('workers', $column),
        );
        if ($missingColumns) {
            Schema::table('workers', function (Blueprint $table) use ($missingColumns) {
                foreach ($missingColumns as $column) {
                    $table->string($column, 150)->nullable();
                }
            });
        }

        $legacyWorkers = DB::table('workers')->whereNull('first_name')->whereNull('last_name');
        $legacyWorkers->select('id', 'name')->chunkById(500, function ($workers) use ($legacyWorkers) {
            foreach ($workers as $worker) {
                // The original record has no boundary between given and family names.
                $parts = preg_split('/\s+/u', Str::trim($worker->name), 2, PREG_SPLIT_NO_EMPTY);

                (clone $legacyWorkers)->where('id', $worker->id)->where('name', $worker->name)->update([
                    'first_name' => $parts[0] ?? null,
                    'last_name' => $parts[1] ?? null,
                ]);
            }
        });
    }

    public function down(): void
    {
        Schema::table('workers', function (Blueprint $table) {
            $table->dropColumn(['first_name', 'last_name']);
        });
    }
};
