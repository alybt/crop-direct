<?php

namespace Tests\Feature;

use App\Models\User;
use App\Models\YieldCalculationModel;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class YieldCalculationModelArtifactTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->seed();
    }

    public function test_admin_can_import_an_artifact_to_update_and_add_model_definitions(): void
    {
        $admin = User::where('email', 'admin@cropdirect.ph')->firstOrFail();
        Sanctum::actingAs($admin);

        $artifact = [
            'format' => 'crop-direct-yield-models',
            'version' => 1,
            'models' => [
                [
                    'code' => 'TREE_AGE_CANOPY',
                    'name' => 'Updated Tree Yield Model',
                    'description' => 'Updated from an artifact.',
                    'required_inputs' => ['bearing_count'],
                    'formula_config' => ['variety_baselines' => ['MANGO-CARABAO' => ['base_yield_per_tree_kg' => 180]]],
                ],
                [
                    'code' => 'CUSTOM_ARTIFACT_MODEL',
                    'name' => 'Custom Artifact Model',
                    'description' => null,
                    'required_inputs' => ['area_hectares'],
                    'formula_config' => ['default_multiplier' => 1.1],
                ],
            ],
        ];

        $this->post('/api/yield-calculation-models/import', [
            'file' => UploadedFile::fake()->createWithContent(
                'yield-models.json',
                json_encode($artifact, JSON_THROW_ON_ERROR),
            ),
        ], [
            'Accept' => 'application/json',
        ])->assertOk()
            ->assertExactJson(['created' => 1, 'updated' => 1, 'total' => 2]);

        $this->assertSame(
            'Updated Tree Yield Model',
            YieldCalculationModel::where('code', 'TREE_AGE_CANOPY')->value('name'),
        );
        $this->assertSame(
            ['variety_baselines' => ['MANGO-CARABAO' => ['base_yield_per_tree_kg' => 180]]],
            YieldCalculationModel::where('code', 'TREE_AGE_CANOPY')->value('formula_config'),
        );
        $this->assertDatabaseHas('yield_calculation_models', [
            'code' => 'CUSTOM_ARTIFACT_MODEL',
            'name' => 'Custom Artifact Model',
        ]);
    }
}
