<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('branch_workers', function (Blueprint $table) {
            $table->foreignId('branch_id')->constrained()->restrictOnDelete();
            $table->foreignId('worker_id')->constrained()->cascadeOnDelete();
            $table->primary(['branch_id', 'worker_id']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('branch_workers');
    }
};
