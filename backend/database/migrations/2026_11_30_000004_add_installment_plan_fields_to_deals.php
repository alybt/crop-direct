<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /** Persist the installment preview inputs so the interest schedule can be rebuilt safely. */
    public function up(): void
    {
        Schema::table('deals', function (Blueprint $table) {
            if (! Schema::hasColumn('deals', 'installment_months')) {
                $table->unsignedInteger('installment_months')->nullable();
            }
            if (! Schema::hasColumn('deals', 'interest_rate')) {
                $table->decimal('interest_rate', 5, 2)->nullable();
            }
        });
    }

    public function down(): void
    {
        Schema::table('deals', function (Blueprint $table) {
            if (Schema::hasColumn('deals', 'interest_rate')) {
                $table->dropColumn('interest_rate');
            }
            if (Schema::hasColumn('deals', 'installment_months')) {
                $table->dropColumn('installment_months');
            }
        });
    }
};
