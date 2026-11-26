<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * One deal can be carried by several vehicles/trips. Each row is a part of
     * the ordered quantity with its own transit and inspection outcome.
     */
    public function up(): void
    {
        Schema::create('deal_deliveries', function (Blueprint $table) {
            $table->id();
            $table->foreignId('deal_id')->constrained('deals')->restrictOnDelete();
            $table->unsignedInteger('trip_number');
            $table->decimal('quantity_kg', 10, 2);
            $table->string('vehicle', 100)->nullable();
            $table->string('driver', 100)->nullable();
            $table->date('departure_date')->nullable();
            $table->date('arrival_date')->nullable();
            $table->string('status', 50)->default('planned');
            $table->string('inspection_status', 50)->nullable();
            $table->boolean('accepted')->nullable();
            $table->text('reason')->nullable();
            $table->text('notes')->nullable();
            $table->timestamps();

            $table->unique(['deal_id', 'trip_number']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('deal_deliveries');
    }
};
