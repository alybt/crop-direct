<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('yield_forecast_settings', function (Blueprint $table) {
            $table->id();
            $table->boolean('enabled')->default(true);
            $table->unsignedTinyInteger('minimum_trend_records')->default(3);
            $table->timestamps();
        });

        DB::table('yield_forecast_settings')->insert([
            'id' => 1,
            'enabled' => true,
            'minimum_trend_records' => 3,
            'created_at' => now(),
            'updated_at' => now(),
        ]);
    }

    public function down(): void
    {
        Schema::dropIfExists('yield_forecast_settings');
    }
};
