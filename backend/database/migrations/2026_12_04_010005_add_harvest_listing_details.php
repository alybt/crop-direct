<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('listings', function (Blueprint $table) {
            $table->foreignId('forecast_cycle_id')->nullable()->constrained('cycles')->restrictOnDelete();
            $table->date('expected_harvest_on')->nullable();
            $table->string('crop_photo_path')->nullable();
        });
        Schema::create('listing_interests', function (Blueprint $table) {
            $table->foreignId('listing_id')->constrained()->restrictOnDelete();
            $table->foreignId('buyer_id')->constrained('users')->restrictOnDelete();
            $table->timestamps();
            $table->primary(['listing_id', 'buyer_id']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('listing_interests');
        Schema::table('listings', function (Blueprint $table) {
            $table->dropConstrainedForeignId('forecast_cycle_id');
            $table->dropColumn(['expected_harvest_on', 'crop_photo_path']);
        });
    }
};
