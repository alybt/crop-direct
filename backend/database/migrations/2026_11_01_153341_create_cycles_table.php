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
        Schema::create('cycles', function (Blueprint $table) {
            $table->id();
            $table->foreignId('crop_id')->constrained('crops')->restrictOnDelete();
            $table->foreignId('farmer_id')->constrained('users')->restrictOnDelete();
            $table->decimal('total_puhunan', 12, 2)->nullable();
            $table->string('status', 50)->nullable();
            $table->decimal('target_profit', 12, 2)->default(0.00);
            $table->date('date_from')->nullable();
            $table->date('date_to')->nullable();
            $table->softDeletes();
        });
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::dropIfExists('cycles');
    }
};
