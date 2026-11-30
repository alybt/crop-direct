<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Damaged (sira) and missing (kulang) kilograms found at inspection are kept
 * on the delivery that arrived short. A replacement trip can point back to the
 * delivery it covers so the deal can still be completed at the agreed price.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('deal_deliveries', function (Blueprint $table) {
            foreach (['damaged_kg', 'missing_kg'] as $column) {
                if (! Schema::hasColumn('deal_deliveries', $column)) {
                    $table->decimal($column, 10, 2)->default(0);
                }
            }

            if (! Schema::hasColumn('deal_deliveries', 'deduction_reason')) {
                $table->text('deduction_reason')->nullable();
            }

            if (! Schema::hasColumn('deal_deliveries', 'replaces_delivery_id')) {
                $table->unsignedBigInteger('replaces_delivery_id')->nullable();
                $table->index('replaces_delivery_id', 'idx_deal_deliveries_replaces');
            }
        });

        // Whole-lot deals (no split trips) record the same shortfall on the
        // accepted inspection so both paths compute the same billable kg.
        Schema::table('deal_inspections', function (Blueprint $table) {
            foreach (['damaged_kg', 'missing_kg'] as $column) {
                if (! Schema::hasColumn('deal_inspections', $column)) {
                    $table->decimal($column, 10, 2)->default(0);
                }
            }

            if (! Schema::hasColumn('deal_inspections', 'deduction_reason')) {
                $table->text('deduction_reason')->nullable();
            }
        });
    }

    public function down(): void
    {
        Schema::table('deal_deliveries', function (Blueprint $table) {
            $table->dropIndex('idx_deal_deliveries_replaces');
            $table->dropColumn([
                'damaged_kg',
                'missing_kg',
                'deduction_reason',
                'replaces_delivery_id',
            ]);
        });

        Schema::table('deal_inspections', function (Blueprint $table) {
            $table->dropColumn(['damaged_kg', 'missing_kg', 'deduction_reason']);
        });
    }
};
