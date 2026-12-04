<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('admin_marketplace_edits', function (Blueprint $table) {
            $table->id();
            $table->string('target_type', 30);
            $table->unsignedBigInteger('target_id');
            $table->string('action', 50);
            $table->json('old_values');
            $table->json('new_values');
            $table->text('reason');
            $table->foreignId('edited_by')->nullable()->constrained('users')->nullOnDelete();
            $table->string('editor_name');
            $table->timestamps();
            $table->index(['target_type', 'target_id', 'created_at'], 'admin_marketplace_edits_target_created_idx');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('admin_marketplace_edits');
    }
};
