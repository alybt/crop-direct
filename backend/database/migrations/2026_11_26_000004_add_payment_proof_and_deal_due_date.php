<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Buyers can attach a receipt/photo to a recorded payment, and sellers can
     * set a due date for the remaining balance of a deal.
     */
    public function up(): void
    {
        Schema::table('payments', function (Blueprint $table) {
            if (! Schema::hasColumn('payments', 'proof_path')) {
                $table->string('proof_path')->nullable();
            }
            if (! Schema::hasColumn('payments', 'proof_name')) {
                $table->string('proof_name')->nullable();
            }
            if (! Schema::hasColumn('payments', 'proof_mime')) {
                $table->string('proof_mime', 100)->nullable();
            }
            if (! Schema::hasColumn('payments', 'proof_uploaded_at')) {
                $table->timestamp('proof_uploaded_at')->nullable();
            }
        });

        Schema::table('deals', function (Blueprint $table) {
            if (! Schema::hasColumn('deals', 'due_date')) {
                $table->date('due_date')->nullable();
            }
        });
    }

    public function down(): void
    {
        Schema::table('payments', function (Blueprint $table) {
            foreach (['proof_path', 'proof_name', 'proof_mime', 'proof_uploaded_at'] as $column) {
                if (Schema::hasColumn('payments', $column)) {
                    $table->dropColumn($column);
                }
            }
        });

        Schema::table('deals', function (Blueprint $table) {
            if (Schema::hasColumn('deals', 'due_date')) {
                $table->dropColumn('due_date');
            }
        });
    }
};
