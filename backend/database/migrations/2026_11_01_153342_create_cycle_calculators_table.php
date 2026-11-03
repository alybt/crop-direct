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
        Schema::create('cycle_calculators', function (Blueprint $table) {
            $table->id();
            $table->foreignId('cycle_id')->constrained('cycles')->restrictOnDelete();
            $table->decimal('desired_profit', 12, 2);
            $table->decimal('expected_yield_kg', 10, 2)->nullable();
            $table->decimal('target_selling_price_per_kg', 10, 2)->nullable();
            $table->decimal('projected_roi_percentage', 5, 2)->nullable();
            $table->timestamp('created_at')->useCurrent();
        });
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::dropIfExists('cycle_calculators');
    }
};
