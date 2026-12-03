<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('workers', function (Blueprint $table) {
            if (Schema::hasColumn('workers', 'branch_id')) {
                $table->dropConstrainedForeignId('branch_id');
            }
        });
    }

    public function down(): void
    {
        Schema::table('workers', function (Blueprint $table) {
            if (!Schema::hasColumn('workers', 'branch_id')) {
                $table->foreignId('branch_id')->nullable()->after('business_id')->constrained('branches')->nullOnDelete();
            }
        });
    }
};
