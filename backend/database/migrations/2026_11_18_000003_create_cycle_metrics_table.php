<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/** Derived per-cycle performance metrics from the reference spreadsheet. */
return new class extends Migration
{
    public function up(): void
    {
        if (Schema::hasTable('cycle_metrics')) {
            return;
        }

        Schema::create('cycle_metrics', function (Blueprint $table) {
            $table->id();
            $table->foreignId('cycle_id')->constrained('cycles')->restrictOnDelete();
            $table->decimal('cost_per_tree', 10, 2)->nullable();
            $table->decimal('yield_per_tree_kg', 10, 2)->nullable();
            $table->decimal('cost_per_kg', 10, 2)->nullable();
            $table->decimal('break_even_price_per_kg', 10, 2)->nullable();
            $table->decimal('average_selling_price_per_kg', 10, 2)->nullable();
            $table->decimal('net_income', 12, 2)->nullable();
            $table->decimal('net_income_per_tree', 10, 2)->nullable();
            $table->decimal('profit_margin_percentage', 5, 2)->nullable();
            $table->timestamp('created_at')->useCurrent();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('cycle_metrics');
    }
};
