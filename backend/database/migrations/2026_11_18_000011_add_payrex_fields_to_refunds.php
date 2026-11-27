<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Refunds can be issued through PayRex when the original payment was made
 * through PayRex. Manual refunds keep these columns null.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('refunds', function (Blueprint $table) {
            if (! Schema::hasColumn('refunds', 'payrex_refund_id')) {
                $table->string('payrex_refund_id')->nullable()->unique();
            }
            if (! Schema::hasColumn('refunds', 'payrex_status')) {
                $table->string('payrex_status', 30)->nullable();
            }
        });
    }

    public function down(): void
    {
        Schema::table('refunds', function (Blueprint $table) {
            $table->dropColumn(['payrex_status', 'payrex_refund_id']);
        });
    }
};
