<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Run the migrations.
     */
    public function up(): void
    {
        Schema::table('cycles', function (Blueprint $table) {
            if (!Schema::hasColumn('cycles', 'date_from')) {
                $table->date('date_from')->nullable()->after('target_profit');
            }
            if (!Schema::hasColumn('cycles', 'date_to')) {
                $table->date('date_to')->nullable()->after('date_from');
            }
        });
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::table('cycles', function (Blueprint $table) {
            if (Schema::hasColumn('cycles', 'date_to')) {
                $table->dropColumn('date_to');
            }
            if (Schema::hasColumn('cycles', 'date_from')) {
                $table->dropColumn('date_from');
            }
        });
    }
};
