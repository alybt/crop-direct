<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/** Profit-sharing breakdown from the reference spreadsheet. */
return new class extends Migration
{
    public function up(): void
    {
        if (Schema::hasTable('cycle_profit_shares')) {
            return;
        }

        Schema::create('cycle_profit_shares', function (Blueprint $table) {
            $table->id();
            $table->foreignId('cycle_id')->constrained('cycles')->restrictOnDelete();
            $table->string('stakeholder_role', 150);
            $table->integer('share_count')->nullable();
            $table->decimal('percentage', 5, 2);
            $table->text('description')->nullable();
            $table->timestamp('created_at')->useCurrent();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('cycle_profit_shares');
    }
};
