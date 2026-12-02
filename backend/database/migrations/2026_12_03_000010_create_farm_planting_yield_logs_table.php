<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('farm_planting_yield_logs', function (Blueprint $table) {
            $table->id();
            $table->foreignId('planting_id')->constrained('farm_plantings')->cascadeOnDelete();
            $table->foreignId('cycle_id')->nullable()->constrained('cycles')->nullOnDelete();
            $table->foreignId('calculation_model_id')->nullable()->constrained('yield_calculation_models')->nullOnDelete();
            $table->date('target_harvest_date')->nullable();
            $table->decimal('weather_multiplier', 8, 4)->nullable();
            $table->json('calculation_inputs')->nullable();
            $table->decimal('predicted_yield_kg', 12, 3)->nullable();
            $table->decimal('actual_yield_kg', 12, 3)->nullable();
            $table->decimal('quantity_harvested_kg', 12, 3)->nullable();
            $table->decimal('quantity_remaining_kg', 12, 3)->nullable();
            $table->string('quality_grade', 100)->nullable();
            $table->date('harvested_at')->nullable();
            $table->timestamp('created_at')->nullable();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('farm_planting_yield_logs');
    }
};
