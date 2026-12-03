<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('crop_market_prices', function (Blueprint $table) {
            $table->id();
            $table->foreignId('crop_id')->nullable()->constrained('crops')->nullOnDelete();
            $table->foreignId('crop_variety_id')->nullable()->constrained('crop_varieties')->nullOnDelete();
            $table->string('crop_name', 255);
            $table->string('variety_name', 255)->nullable();
            $table->string('region', 255)->nullable();
            $table->string('market', 255)->nullable();
            $table->string('unit', 50)->default('kg');
            $table->decimal('min_price', 12, 2)->nullable();
            $table->decimal('max_price', 12, 2)->nullable();
            $table->decimal('avg_price', 12, 2)->nullable();
            $table->string('currency', 10)->default('PHP');
            $table->string('source', 255)->nullable();
            $table->date('price_date')->nullable();
            $table->timestamps();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('crop_market_prices');
    }
};
