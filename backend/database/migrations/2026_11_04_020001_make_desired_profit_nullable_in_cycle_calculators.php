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
        Schema::table('cycle_calculators', function (Blueprint $table) {
            $table->decimal('desired_profit', 12, 2)->default(0.00)->nullable()->change();
        });
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::table('cycle_calculators', function (Blueprint $table) {
            $table->decimal('desired_profit', 12, 2)->nullable(false)->change();
        });
    }
};
