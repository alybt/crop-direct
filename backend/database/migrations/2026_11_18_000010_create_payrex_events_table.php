<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * PayRex webhook events are stored once so retries cannot double-apply a
 * payment or refund.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('payrex_events', function (Blueprint $table) {
            $table->string('id')->primary();
            $table->string('type', 100)->nullable();
            $table->longText('payload')->nullable();
            $table->timestamp('processed_at')->nullable();
            $table->timestamps();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('payrex_events');
    }
};
