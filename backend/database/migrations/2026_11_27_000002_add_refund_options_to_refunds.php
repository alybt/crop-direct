<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Refunds can be a full return, a percentage of what the buyer paid, or an
 * exact amount. The final amount is still stored in `amount` so existing
 * reports and PayRex flows keep working unchanged.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('refunds', function (Blueprint $table) {
            $table->string('refund_type', 20)->nullable()->after('amount');
            $table->decimal('refund_percentage', 5, 2)->nullable()->after('refund_type');
        });
    }

    public function down(): void
    {
        Schema::table('refunds', function (Blueprint $table) {
            $table->dropColumn(['refund_type', 'refund_percentage']);
        });
    }
};
