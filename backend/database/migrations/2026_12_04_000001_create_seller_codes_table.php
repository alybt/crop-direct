<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('seller_codes', function (Blueprint $table) {
            $table->id();
            $table->foreignId('issuer_id')->constrained('users')->cascadeOnDelete();
            $table->foreignId('recipient_user_id')->constrained('users')->cascadeOnDelete();
            $table->char('code_hash', 64)->unique();
            $table->timestamp('expires_at');
            $table->timestamp('redeemed_at')->nullable();
            $table->timestamps();

            $table->index(['recipient_user_id', 'redeemed_at', 'expires_at']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('seller_codes');
    }
};
