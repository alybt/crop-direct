<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('crop_agronomy_profiles', function (Blueprint $table) {
            $table->id();
            $table->foreignId('crop_id')->unique()->constrained('crops')->cascadeOnDelete();
            $table->integer('days_to_maturity')->nullable();
            $table->decimal('years_to_first_bearing', 6, 2)->nullable();
            $table->integer('productive_lifespan_years')->nullable();
            $table->decimal('row_spacing_m', 8, 2)->nullable();
            $table->decimal('plant_spacing_m', 8, 2)->nullable();
            $table->integer('plants_per_hectare')->nullable();
            $table->decimal('min_yield_kg_per_plant_year', 10, 3)->nullable();
            $table->decimal('max_yield_kg_per_plant_year', 10, 3)->nullable();
            $table->decimal('min_yield_kg_per_ha', 12, 3)->nullable();
            $table->decimal('max_yield_kg_per_ha', 12, 3)->nullable();
            $table->decimal('min_temp_c', 5, 2)->nullable();
            $table->decimal('max_temp_c', 5, 2)->nullable();
            $table->integer('min_rainfall_mm')->nullable();
            $table->integer('max_rainfall_mm')->nullable();
            $table->integer('min_altitude_m')->nullable();
            $table->integer('max_altitude_m')->nullable();
            $table->decimal('soil_ph_min', 4, 2)->nullable();
            $table->decimal('soil_ph_max', 4, 2)->nullable();
            $table->json('soil_types')->nullable();
            $table->string('sunlight', 100)->nullable();
            $table->string('water_requirement', 100)->nullable();
            $table->json('planting_months')->nullable();
            $table->json('harvest_months')->nullable();
            $table->json('propagation_methods')->nullable();
            $table->text('notes')->nullable();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('crop_agronomy_profiles');
    }
};
