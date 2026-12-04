<?php

use App\Services\YieldReferenceAgronomySync;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('crop_agronomy_profiles', function (Blueprint $table) {
            $table->foreignId('crop_variety_id')
                ->nullable()
                ->after('crop_id')
                ->constrained('crop_varieties')
                ->nullOnDelete();
            $table->json('yield_reference_summary')->nullable()->after('max_yield_kg_per_ha');
        });

        DB::table('crop_agronomy_profiles as profiles')
            ->join('crops', 'crops.id', '=', 'profiles.crop_id')
            ->whereNotNull('crops.crop_variety_id')
            ->orderBy('profiles.id')
            ->select(['profiles.id', 'crops.crop_variety_id'])
            ->chunk(500, function ($profiles): void {
                foreach ($profiles as $profile) {
                    DB::table('crop_agronomy_profiles')
                        ->where('id', $profile->id)
                        ->update(['crop_variety_id' => $profile->crop_variety_id]);
                }
            });

        $varietyIds = DB::table('crops')
            ->whereNotNull('crop_variety_id')
            ->distinct()
            ->pluck('crop_variety_id')
            ->map(fn ($id) => (int) $id)
            ->all();
        app(YieldReferenceAgronomySync::class)->syncVarieties($varietyIds);
    }

    public function down(): void
    {
        Schema::table('crop_agronomy_profiles', function (Blueprint $table) {
            $table->dropForeign(['crop_variety_id']);
            $table->dropColumn(['crop_variety_id', 'yield_reference_summary']);
        });
    }
};
