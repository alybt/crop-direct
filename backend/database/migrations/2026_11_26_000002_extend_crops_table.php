<?php

use App\Support\CropCatalog;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Turn the crop row into a generic catalogue entry: any harvestable
     * produce can be described, categorised, and listed for bidding.
     * Defaults keep legacy `crop_name`-only inserts working.
     */
    public function up(): void
    {
        Schema::table('crops', function (Blueprint $table) {
            $table->foreignId('crop_category_id')
                ->nullable()
                ->constrained('crop_categories')
                ->nullOnDelete();
            $table->string('scientific_name', 150)->nullable();
            $table->string('crop_type', 50)->default(CropCatalog::TYPE_OTHER);
            $table->string('harvest_model', 50)->default(CropCatalog::HARVEST_PERIODIC);
            $table->timestamps();
        });
    }

    public function down(): void
    {
        Schema::table('crops', function (Blueprint $table) {
            $table->dropForeign(['crop_category_id']);
            $table->dropColumn([
                'crop_category_id',
                'scientific_name',
                'crop_type',
                'harvest_model',
                'created_at',
                'updated_at',
            ]);
        });
    }
};
