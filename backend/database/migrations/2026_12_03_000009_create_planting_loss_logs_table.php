<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('planting_loss_logs', function (Blueprint $table) {
            $table->id();
            $table->foreignId('planting_id')->constrained('farm_plantings')->cascadeOnDelete();
            $table->foreignId('recorded_by')->nullable()->constrained('users')->nullOnDelete();
            $table->foreignId('pest_disease_id')->nullable()->constrained('pests_diseases')->nullOnDelete();
            $table->string('loss_category', 100)->default('other');
            $table->date('loss_date');
            $table->unsignedInteger('lost_count')->default(0);
            $table->string('loss_reason', 255)->nullable();
            $table->string('specific_issue', 255)->nullable();
            $table->string('other_cause', 255)->nullable();
            $table->text('action_taken')->nullable();
            $table->timestamp('created_at')->nullable();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('planting_loss_logs');
    }
};
