<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('harvest_yield_references', function (Blueprint $table) {
            $table->id();
            $table->foreignId('crop_id')->nullable()->constrained('crops')->nullOnDelete();
            $table->foreignId('crop_variety_id')->nullable()->constrained('crop_varieties')->nullOnDelete();
            $table->string('crop_name');
            $table->string('variety_name')->nullable();
            $table->string('region')->nullable();
            $table->string('season')->nullable();
            $table->decimal('min_yield', 12, 2)->nullable();
            $table->decimal('max_yield', 12, 2)->nullable();
            $table->decimal('avg_yield', 12, 2)->nullable();
            $table->string('yield_unit', 50)->default('kg/ha');
            $table->string('source')->nullable();
            $table->boolean('is_validated')->default(false);
            $table->foreignId('validated_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamp('validated_at')->nullable();
            $table->text('notes')->nullable();
            $table->timestamps();

            $table->index(['crop_id', 'region']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('harvest_yield_references');
    }
};
