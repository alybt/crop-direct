<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('farm_businesses', function (Blueprint $table) {
            if (!Schema::hasColumn('farm_businesses', 'referral_code')) {
                $table->string('referral_code', 32)->nullable()->unique()->after('business_name');
            }
        });

        Schema::table('workers', function (Blueprint $table) {
            if (!Schema::hasColumn('workers', 'business_id')) {
                $table->foreignId('business_id')->nullable()->after('id')->constrained('farm_businesses')->nullOnDelete();
            }
            if (!Schema::hasColumn('workers', 'branch_id')) {
                $table->foreignId('branch_id')->nullable()->after('business_id')->constrained('branches')->nullOnDelete();
            }
            if (!Schema::hasColumn('workers', 'role_title')) {
                $table->string('role_title', 100)->nullable()->after('name');
            }
            if (!Schema::hasColumn('workers', 'status')) {
                $table->string('status', 50)->default('active')->after('salary');
            }
            if (!Schema::hasColumn('workers', 'created_at')) {
                $table->timestamps();
            }
        });
    }

    public function down(): void
    {
        Schema::table('workers', function (Blueprint $table) {
            foreach (['created_at','updated_at','status','role_title'] as $col) {
                if (Schema::hasColumn('workers', $col)) $table->dropColumn($col);
            }
            if (Schema::hasColumn('workers', 'branch_id')) $table->dropConstrainedForeignId('branch_id');
            if (Schema::hasColumn('workers', 'business_id')) $table->dropConstrainedForeignId('business_id');
        });
        Schema::table('farm_businesses', function (Blueprint $table) {
            if (Schema::hasColumn('farm_businesses', 'referral_code')) $table->dropColumn('referral_code');
        });
    }
};
