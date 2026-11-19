<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Reference-schema update: an expense is now a dated/staged record with a
 * supplier and notes, and its money lives on one or more expense_items rows
 * (qty x unit_price). The legacy category/worker/amount/expense_date columns
 * remain on expenses so old records and API clients keep working.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('expenses', function (Blueprint $table) {
            if (! Schema::hasColumn('expenses', 'supplier_name')) {
                $table->string('supplier_name', 150)->nullable();
            }
            if (! Schema::hasColumn('expenses', 'date')) {
                $table->date('date')->nullable();
            }
            if (! Schema::hasColumn('expenses', 'notes')) {
                $table->text('notes')->nullable();
            }
            if (! Schema::hasColumn('expenses', 'stage')) {
                $table->string('stage', 50)->nullable();
            }
        });

        if (! Schema::hasTable('expense_items')) {
            Schema::create('expense_items', function (Blueprint $table) {
                $table->id();
                $table->foreignId('expense_id')->constrained('expenses')->cascadeOnDelete();
                $table->foreignId('worker_id')->nullable()->constrained('workers')->nullOnDelete();
                $table->date('expense_date')->nullable();
                $table->string('category', 100)->nullable();
                $table->text('description')->nullable();
                $table->decimal('qty', 10, 2)->default(1.00);
                $table->decimal('unit_price', 10, 2)->default(0.00);
                $table->decimal('total_amount', 12, 2)->default(0.00);
            });
        }
    }

    public function down(): void
    {
        Schema::dropIfExists('expense_items');

        Schema::table('expenses', function (Blueprint $table) {
            $table->dropColumn(['supplier_name', 'date', 'notes', 'stage']);
        });
    }
};
