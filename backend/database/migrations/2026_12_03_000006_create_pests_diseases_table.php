<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('pests_diseases', function (Blueprint $table) {
            $table->id();
            $table->string('name', 255)->unique();
            $table->string('scientific_name', 255)->nullable();
            $table->string('category', 100)->nullable();
            $table->text('symptoms')->nullable();
            $table->text('prevention')->nullable();
            $table->text('treatment')->nullable();
            $table->string('image_path', 255)->nullable();
        });

        Schema::create('crop_pest_disease', function (Blueprint $table) {
            $table->foreignId('crop_id')->constrained('crops')->cascadeOnDelete();
            $table->foreignId('pest_disease_id')->constrained('pests_diseases')->cascadeOnDelete();
            $table->string('severity', 100)->nullable();
            $table->text('notes')->nullable();
            $table->primary(['crop_id', 'pest_disease_id']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('crop_pest_disease');
        Schema::dropIfExists('pests_diseases');
    }
};
