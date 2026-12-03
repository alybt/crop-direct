<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('crop_varieties', function (Blueprint $table) {
            if (!Schema::hasColumn('crop_varieties', 'type')) {
                $table->string('type', 100)->nullable()->after('name');
            }
        });

        Schema::table('crops', function (Blueprint $table) {
            if (Schema::hasColumn('crops', 'crop_name')) {
                $table->string('crop_name', 255)->nullable()->change();
            }
        });
    }

    public function down(): void
    {
        Schema::table('crops', function (Blueprint $table) {
            if (Schema::hasColumn('crops', 'crop_name')) {
                $table->string('crop_name', 255)->nullable(false)->change();
            }
        });
        Schema::table('crop_varieties', function (Blueprint $table) {
            if (Schema::hasColumn('crop_varieties', 'type')) {
                $table->dropColumn('type');
            }
        });
    }
};
