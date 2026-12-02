<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('farm_plantings', function (Blueprint $table) {
            $table->id();
            $table->foreignId('branch_id')->constrained('branches')->cascadeOnDelete();
            $table->foreignId('business_id')->nullable()->constrained('farm_businesses')->nullOnDelete();
            $table->foreignId('crop_id')->constrained('crops')->restrictOnDelete();
            $table->unsignedBigInteger('cycle_id')->nullable();
            $table->foreignId('management_level_id')->nullable()->constrained('management_levels')->nullOnDelete();
            $table->string('batch_label', 255)->nullable();
            $table->date('planting_date')->nullable();
            $table->unsignedInteger('initial_planted_count')->default(0);
            $table->unsignedInteger('current_alive_count')->default(0);
            $table->unsignedInteger('bearing_count')->default(0);
            $table->decimal('area_hectares', 10, 4)->nullable();
            $table->decimal('avg_canopy_diameter_m', 8, 2)->nullable();
            $table->string('management_level', 100)->nullable();
            $table->decimal('management_multiplier', 8, 4)->nullable();
            $table->string('status', 100)->nullable();
            $table->timestamps();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('farm_plantings');
    }
};
