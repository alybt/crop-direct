<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * A buyer may owe part of a deal ("utang"). Installments split that balance
     * into amounts with their own deadlines; payment_terms/collect_on_delivery
     * describe when the seller expects to collect them.
     */
    public function up(): void
    {
        Schema::table('deals', function (Blueprint $table) {
            if (! Schema::hasColumn('deals', 'payment_terms')) {
                $table->string('payment_terms', 200)->nullable();
            }
            if (! Schema::hasColumn('deals', 'collect_on_delivery')) {
                $table->boolean('collect_on_delivery')->default(false);
            }
        });

        Schema::create('deal_installments', function (Blueprint $table) {
            $table->id();
            $table->foreignId('deal_id')->constrained('deals')->restrictOnDelete();
            $table->unsignedInteger('installment_number');
            $table->string('label', 100)->nullable();
            $table->decimal('amount', 12, 2);
            $table->decimal('paid_amount', 12, 2)->default(0);
            $table->date('due_date')->nullable();
            $table->string('status', 50)->default('pending');
            $table->dateTime('paid_at')->nullable();
            $table->foreignId('payment_id')->nullable()->constrained('payments')->nullOnDelete();
            $table->text('notes')->nullable();
            $table->timestamps();

            $table->unique(['deal_id', 'installment_number']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('deal_installments');

        Schema::table('deals', function (Blueprint $table) {
            if (Schema::hasColumn('deals', 'collect_on_delivery')) {
                $table->dropColumn('collect_on_delivery');
            }
            if (Schema::hasColumn('deals', 'payment_terms')) {
                $table->dropColumn('payment_terms');
            }
        });
    }
};
