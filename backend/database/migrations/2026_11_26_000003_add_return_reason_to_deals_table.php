<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * A refused lot is a distinct outcome from a cancellation: the buyer
     * rejected the whole delivery and the reason is kept on the deal.
     */
    public function up(): void
    {
        Schema::table('deals', function (Blueprint $table) {
            if (! Schema::hasColumn('deals', 'return_reason')) {
                $table->text('return_reason')->nullable();
            }
        });
    }

    public function down(): void
    {
        Schema::table('deals', function (Blueprint $table) {
            if (Schema::hasColumn('deals', 'return_reason')) {
                $table->dropColumn('return_reason');
            }
        });
    }
};
