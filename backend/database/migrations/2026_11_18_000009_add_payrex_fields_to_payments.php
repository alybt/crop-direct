<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * PayRex Checkout records live alongside manually recorded payments.
 * Existing rows keep their previous behaviour: a null payment_status means
 * the payment was simply recorded by a manager.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('payments', function (Blueprint $table) {
            if (! Schema::hasColumn('payments', 'payrex_checkout_id')) {
                $table->string('payrex_checkout_id')->nullable()->unique();
            }
            if (! Schema::hasColumn('payments', 'payrex_payment_intent_id')) {
                $table->string('payrex_payment_intent_id')->nullable()->index();
            }
            if (! Schema::hasColumn('payments', 'payrex_payment_id')) {
                $table->string('payrex_payment_id')->nullable()->index();
            }
            if (! Schema::hasColumn('payments', 'payrex_status')) {
                $table->string('payrex_status', 30)->nullable();
            }
            if (! Schema::hasColumn('payments', 'payment_status')) {
                $table->string('payment_status', 30)->nullable();
            }
            if (! Schema::hasColumn('payments', 'currency')) {
                $table->string('currency', 10)->nullable();
            }
            if (! Schema::hasColumn('payments', 'failure_reason')) {
                $table->text('failure_reason')->nullable();
            }
        });
    }

    public function down(): void
    {
        Schema::table('payments', function (Blueprint $table) {
            $table->dropColumn([
                'failure_reason',
                'currency',
                'payment_status',
                'payrex_status',
                'payrex_payment_id',
                'payrex_payment_intent_id',
                'payrex_checkout_id',
            ]);
        });
    }
};
