<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Reference-schema update: a cycle now carries its own planned length,
 * explicit start/end dates, and production stage. The older
 * date_from / date_to columns are kept for compatibility with existing data.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('cycles', function (Blueprint $table) {
            if (! Schema::hasColumn('cycles', 'length_days')) {
                $table->integer('length_days')->nullable();
            }
            if (! Schema::hasColumn('cycles', 'starting_date')) {
                $table->date('starting_date')->nullable();
            }
            if (! Schema::hasColumn('cycles', 'end_date')) {
                $table->date('end_date')->nullable();
            }
            if (! Schema::hasColumn('cycles', 'stage')) {
                $table->string('stage', 50)->nullable();
            }
        });
    }

    public function down(): void
    {
        Schema::table('cycles', function (Blueprint $table) {
            $table->dropColumn(['length_days', 'starting_date', 'end_date', 'stage']);
        });
    }
};
