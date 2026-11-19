<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Reference-schema update: payments belong to a deal. Previously the column
 * was also (incorrectly) reused for local buys; local buys no longer have
 * payments in the reference structure.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('payments', function (Blueprint $table) {
            $table->foreign('deal_id_local_id', 'fk_payments_deal_id')
                ->references('id')
                ->on('deals')
                ->restrictOnDelete();
        });
    }

    public function down(): void
    {
        Schema::table('payments', function (Blueprint $table) {
            $table->dropForeign('fk_payments_deal_id');
        });
    }
};
