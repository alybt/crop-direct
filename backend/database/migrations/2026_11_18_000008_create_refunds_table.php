<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Additive refund workflow: a cancelled deal keeps one refund record. The
 * buyer requests it, the manager records the actual refund. Normal payments
 * stay untouched so financial totals do not change.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('refunds', function (Blueprint $table) {
            $table->id();
            $table->foreignId('deal_id')->constrained('deals')->restrictOnDelete();
            $table->decimal('amount', 10, 2)->nullable();
            $table->string('status', 20)->default('requested');
            $table->text('reason')->nullable();
            $table->timestamp('requested_at')->nullable();
            $table->timestamp('refunded_at')->nullable();
            $table->text('refund_note')->nullable();
            $table->timestamps();

            $table->unique('deal_id');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('refunds');
    }
};
