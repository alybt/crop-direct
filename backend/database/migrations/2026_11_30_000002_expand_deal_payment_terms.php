<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * A deal can now agree to several payment scenarios, stored one per line in
     * payment_terms, so the old 200-character limit is no longer enough.
     */
    public function up(): void
    {
        Schema::table('deals', function (Blueprint $table) {
            if (Schema::hasColumn('deals', 'payment_terms')) {
                $table->text('payment_terms')->nullable()->change();
            }
        });
    }

    public function down(): void
    {
        // Keep the wider column: reverting to string(200) would truncate saved terms.
    }
};
