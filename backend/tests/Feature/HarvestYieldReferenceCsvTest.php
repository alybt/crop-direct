<?php

namespace Tests\Feature;

use App\Models\Crop;
use App\Models\CropAgronomyProfile;
use App\Models\CropVariety;
use App\Models\HarvestYieldReference;
use App\Models\User;
use App\Services\YieldReferenceAgronomySync;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class HarvestYieldReferenceCsvTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->seed();
    }

    public function test_admin_can_import_and_update_yield_references_from_csv(): void
    {
        $admin = User::where('email', 'admin@cropdirect.ph')->firstOrFail();
        Sanctum::actingAs($admin);
        $existing = HarvestYieldReference::create([
            'crop_name' => 'Old Mango',
            'yield_unit' => 'kg/tree',
            'is_validated' => true,
            'validated_by' => $admin->id,
            'validated_at' => now(),
        ]);
        $csv = implode("\r\n", [
            'id,crop_id,crop_variety_id,crop_name,variety_name,region,season,min_yield,max_yield,avg_yield,yield_unit,source,is_validated,notes',
            "{$existing->id},,,Mango,Carabao,Region IX,2026,1,2,1.5,kg/tree,Admin CSV,true,Updated note",
            ',,,Banana,Lakatan,,,,,15,kg/bunch,New source,true,Imported note',
        ]);

        $this->post('/api/harvest-yield-references/import', [
            'file' => UploadedFile::fake()->createWithContent('yield-data.csv', $csv),
        ], [
            'Accept' => 'application/json',
        ])->assertOk()
            ->assertExactJson(['imported' => 1, 'updated' => 1, 'total' => 2]);

        $this->assertDatabaseHas('harvest_yield_references', [
            'id' => $existing->id,
            'crop_name' => 'Mango',
            'is_validated' => false,
            'validated_by' => null,
            'notes' => 'Updated note',
        ]);
        $this->assertDatabaseHas('harvest_yield_references', [
            'crop_name' => 'Banana',
            'variety_name' => 'Lakatan',
            'is_validated' => false,
            'validated_by' => null,
            'notes' => 'Imported note',
        ]);
    }

    public function test_validated_general_references_are_summarized_by_crop_variety_and_unit(): void
    {
        $variety = CropVariety::create(['name' => 'Carabao']);
        $crop = Crop::create([
            'crop_name' => 'Mango',
            'crop_variety_id' => $variety->id,
        ]);
        $perPlant = HarvestYieldReference::create([
            'crop_id' => $crop->id,
            'crop_name' => 'Mango',
            'variety_name' => 'Carabao',
            'min_yield' => 10,
            'max_yield' => 20,
            'avg_yield' => 15,
            'yield_unit' => 'kg/tree',
            'is_validated' => true,
        ]);
        $perHectare = HarvestYieldReference::create([
            'crop_id' => $crop->id,
            'crop_name' => 'Mango',
            'variety_name' => 'Carabao',
            'min_yield' => 1,
            'max_yield' => 3,
            'avg_yield' => 2,
            'yield_unit' => 't/ha',
            'is_validated' => true,
        ]);
        $regional = HarvestYieldReference::create([
            'crop_id' => $crop->id,
            'crop_name' => 'Mango',
            'variety_name' => 'Carabao',
            'region' => 'Northern region',
            'min_yield' => 100,
            'max_yield' => 200,
            'avg_yield' => 150,
            'yield_unit' => 'kg/tree',
            'is_validated' => true,
        ]);

        app(YieldReferenceAgronomySync::class)->syncReferences([$perPlant, $perHectare, $regional]);

        $profile = CropAgronomyProfile::where('crop_id', $crop->id)->firstOrFail();
        $this->assertSame($variety->id, $profile->crop_variety_id);
        $this->assertEquals([
            'per_plant' => [
                'unit' => 'kg/plant',
                'min_yield' => 10.0,
                'max_yield' => 20.0,
                'avg_yield' => 15.0,
                'reference_count' => 1,
            ],
            'per_hectare' => [
                'unit' => 'kg/ha',
                'min_yield' => 1000.0,
                'max_yield' => 3000.0,
                'avg_yield' => 2000.0,
                'reference_count' => 1,
            ],
        ], $profile->yield_reference_summary);
    }
}
