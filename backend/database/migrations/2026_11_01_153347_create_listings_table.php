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
        Schema::create('listings', function (Blueprint $table) {
            $table->id();
            $table->foreignId('stock_id')->constrained('stocks')->restrictOnDelete();
            $table->decimal('quantity_kg', 10, 2)->nullable();
            $table->decimal('asking_price_per_kg', 10, 2)->nullable();
            $table->boolean('is_transportation_avail')->nullable();
            $table->string('status', 50)->nullable();
        });
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::dropIfExists('listings');
    }
};
