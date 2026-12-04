<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('users', function (Blueprint $table) {
            $table->string('personal_street', 255)->nullable();
            $table->string('personal_barangay', 100)->nullable();
            $table->string('personal_city_municipality', 100)->nullable();
            $table->string('personal_province', 100)->nullable();
            $table->string('personal_region', 100)->nullable();
            $table->string('personal_postal_code', 20)->nullable();
        });
    }

    public function down(): void
    {
        Schema::table('users', function (Blueprint $table) {
            $table->dropColumn([
                'personal_street',
                'personal_barangay',
                'personal_city_municipality',
                'personal_province',
                'personal_region',
                'personal_postal_code',
            ]);
        });
    }
};
