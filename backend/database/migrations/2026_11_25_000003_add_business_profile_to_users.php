<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Company / farm group details and a structured address on each user.
     * Required for sellers and business owners, optional for everyone else.
     */
    public function up(): void
    {
        Schema::table('users', function (Blueprint $table) {
            $table->string('company_name', 150)->nullable()->after('birthdate');
            $table->string('business_type', 100)->nullable()->after('company_name');
            $table->string('tin_dti_number', 100)->nullable()->after('business_type');
            $table->string('street', 255)->nullable()->after('tin_dti_number');
            $table->string('barangay', 100)->nullable()->after('street');
            $table->string('city_municipality', 100)->nullable()->after('barangay');
            $table->string('province', 100)->nullable()->after('city_municipality');
            $table->string('region', 100)->nullable()->after('province');
            $table->string('postal_code', 20)->nullable()->after('region');
        });
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::table('users', function (Blueprint $table) {
            $table->dropColumn([
                'company_name',
                'business_type',
                'tin_dti_number',
                'street',
                'barangay',
                'city_municipality',
                'province',
                'region',
                'postal_code',
            ]);
        });
    }
};
