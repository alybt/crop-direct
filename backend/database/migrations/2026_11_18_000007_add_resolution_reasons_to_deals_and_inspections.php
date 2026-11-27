<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Additive workflow fields: a cancelled or declined deal now keeps the reason
 * for the decision. A lower-price resolution is stored in the existing
 * adjustments table, so no extra price column is needed here.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('deals', function (Blueprint $table) {
            if (! Schema::hasColumn('deals', 'cancellation_reason')) {
                $table->text('cancellation_reason')->nullable();
            }
        });

        Schema::table('deal_inspections', function (Blueprint $table) {
            if (! Schema::hasColumn('deal_inspections', 'reason')) {
                $table->text('reason')->nullable();
            }
        });
    }

    public function down(): void
    {
        Schema::table('deal_inspections', function (Blueprint $table) {
            $table->dropColumn('reason');
        });

        Schema::table('deals', function (Blueprint $table) {
            $table->dropColumn('cancellation_reason');
        });
    }
};
