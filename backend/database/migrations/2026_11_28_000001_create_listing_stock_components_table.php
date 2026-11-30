<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('listing_stock_components', function (Blueprint $table) {
            $table->id();
            $table->foreignId('listing_id')->constrained('listings')->cascadeOnDelete();
            $table->foreignId('stock_id')->constrained('stocks')->restrictOnDelete();
            $table->decimal('quantity_kg', 10, 2);
            $table->decimal('puhunan_per_kg', 10, 2);
            $table->unique(['listing_id', 'stock_id']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('listing_stock_components');
    }
};
