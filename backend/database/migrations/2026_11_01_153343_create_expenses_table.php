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
        Schema::create('expenses', function (Blueprint $table) {
            $table->id();
            $table->foreignId('cycle_id')->constrained('cycles')->restrictOnDelete();
            $table->string('category', 100)->nullable();
            $table->foreignId('worker_id')->nullable()->constrained('workers')->nullOnDelete();
            $table->decimal('amount', 10, 2);
            $table->date('expense_date')->nullable();
            $table->timestamp('input_date')->nullable();
        });
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::dropIfExists('expenses');
    }
};
