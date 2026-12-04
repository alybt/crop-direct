<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('cycle_profit_share_edits', function (Blueprint $table) {
            $table->id();
            $table->foreignId('cycle_profit_share_id')
                ->nullable()
                ->constrained('cycle_profit_shares')
                ->nullOnDelete();
            $table->foreignId('cycle_id')->nullable()->constrained()->nullOnDelete();
            $table->foreignId('edited_by')->nullable()->constrained('users')->nullOnDelete();
            $table->json('old_values');
            $table->json('new_values');
            $table->timestamps();
            $table->index(['cycle_id', 'created_at']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('cycle_profit_share_edits');
    }
};
