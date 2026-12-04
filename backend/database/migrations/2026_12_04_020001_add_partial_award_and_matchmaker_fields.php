<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('offers', function (Blueprint $table) {
            if (! Schema::hasColumn('offers', 'requested_quantity_kg')) {
                $table->decimal('requested_quantity_kg', 10, 2)->nullable();
            }
            if (! Schema::hasColumn('offers', 'estimated_transport_cost')) {
                $table->decimal('estimated_transport_cost', 12, 2)->nullable();
            }
            if (! Schema::hasColumn('offers', 'applicable_discount_amount')) {
                $table->decimal('applicable_discount_amount', 12, 2)->nullable();
            }
            if (! Schema::hasColumn('offers', 'other_selling_expenses')) {
                $table->decimal('other_selling_expenses', 12, 2)->nullable();
            }
        });

        Schema::table('deals', function (Blueprint $table) {
            if (! Schema::hasColumn('deals', 'awarded_quantity_kg')) {
                $table->decimal('awarded_quantity_kg', 10, 2)->nullable();
            }
            if (! Schema::hasColumn('deals', 'released_quantity_kg')) {
                $table->decimal('released_quantity_kg', 10, 2)->nullable();
            }
            if (! Schema::hasColumn('deals', 'estimated_net_profit')) {
                $table->decimal('estimated_net_profit', 12, 2)->nullable();
            }
        });
    }

    public function down(): void
    {
        Schema::table('deals', function (Blueprint $table) {
            $cols = array_values(array_filter(
                ['awarded_quantity_kg', 'released_quantity_kg', 'estimated_net_profit'],
                fn (string $col) => Schema::hasColumn('deals', $col),
            ));
            if ($cols !== []) {
                $table->dropColumn($cols);
            }
        });

        Schema::table('offers', function (Blueprint $table) {
            $cols = array_values(array_filter(
                [
                    'requested_quantity_kg',
                    'estimated_transport_cost',
                    'applicable_discount_amount',
                    'other_selling_expenses',
                ],
                fn (string $col) => Schema::hasColumn('offers', $col),
            ));
            if ($cols !== []) {
                $table->dropColumn($cols);
            }
        });
    }
};
