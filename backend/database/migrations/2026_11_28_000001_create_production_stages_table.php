<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('production_stages', function (Blueprint $table) {
            $table->id();
            $table->foreignId('cycle_id')->constrained()->cascadeOnDelete();
            $table->string('stage', 50);
            $table->date('start_date');
            $table->unsignedInteger('estimated_duration_days');
            $table->date('actual_end_date')->nullable();
            $table->json('revisions')->nullable();
            $table->timestamps();
            $table->unique(['cycle_id', 'stage']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('production_stages');
    }
};
