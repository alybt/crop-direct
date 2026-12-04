<?php

namespace Database\Seeders;

use App\Models\Crop;
use App\Models\CropCategory;
use App\Models\CropStageTemplate;
use App\Models\ProductionTemplate;
use App\Models\User;
use Illuminate\Database\Seeder;

class ProductionTemplateSeeder extends Seeder
{
    public function run(): void
    {
        $adminId = User::where('role', 'admin')->value('id');
        $carabaoCrop = Crop::whereHas('variety', fn ($query) => $query->where('name', 'Carabao Mango'))->first();
        $mangoStages = $carabaoCrop?->stageTemplates()
            ->orderBy('sequence')
            ->get()
            ->map(fn (CropStageTemplate $stage) => [
                'name' => $stage->stage,
                'days' => $stage->default_duration_days,
            ])
            ->all() ?? [];
        if ($mangoStages === []) {
            $mangoStages = [
                ['name' => 'Flower Induction', 'days' => 14],
                ['name' => 'Flowering', 'days' => 21],
                ['name' => 'Fruit Set', 'days' => 30],
                ['name' => 'Fruit Development', 'days' => 45],
                ['name' => 'Harvest', 'days' => 14],
            ];
        }

        $mangoDuration = array_sum(array_column($mangoStages, 'days'));
        foreach ([
            'Carabao Mango',
            'Pico Mango',
            'Katchamita Mango',
            'Apple Mango',
        ] as $varietyName) {
            $crop = Crop::whereHas('variety', fn ($query) => $query->where('name', $varietyName))->first();
            if (! $crop) {
                continue;
            }

            ProductionTemplate::firstOrCreate(
                ['crop_id' => $crop->id, 'name' => "{$varietyName} Production Cycle"],
                [
                    'crop_category_id' => $crop->crop_category_id,
                    'description' => 'Starter schedule based on the crop stage template; adjust timing to local conditions.',
                    'stages' => $mangoStages,
                    'estimated_duration_days' => $mangoDuration,
                    'is_active' => true,
                    'created_by' => $adminId,
                ],
            );
        }

        foreach ([
            [
                'scientific_name' => 'Musa acuminata',
                'name' => 'Lakatan Banana Production Cycle',
                'duration' => 300,
                'stages' => [
                    ['name' => 'Land Preparation', 'days' => 20],
                    ['name' => 'Planting', 'days' => 10],
                    ['name' => 'Vegetative Growth', 'days' => 160],
                    ['name' => 'Flowering and Bunch Emergence', 'days' => 30],
                    ['name' => 'Bunch Development', 'days' => 60],
                    ['name' => 'Harvest', 'days' => 20],
                ],
            ],
            [
                'scientific_name' => 'Manihot esculenta',
                'name' => 'Cassava Production Cycle',
                'duration' => 300,
                'stages' => [
                    ['name' => 'Land Preparation', 'days' => 20],
                    ['name' => 'Planting Stem Cuttings', 'days' => 10],
                    ['name' => 'Crop Establishment', 'days' => 30],
                    ['name' => 'Root Development', 'days' => 200],
                    ['name' => 'Harvest', 'days' => 40],
                ],
            ],
            [
                'scientific_name' => 'Oryza sativa',
                'name' => 'Rice Production Cycle',
                'duration' => 120,
                'stages' => [
                    ['name' => 'Land Preparation', 'days' => 15],
                    ['name' => 'Sowing or Transplanting', 'days' => 15],
                    ['name' => 'Vegetative Growth and Tillering', 'days' => 35],
                    ['name' => 'Panicle Development and Flowering', 'days' => 20],
                    ['name' => 'Grain Filling', 'days' => 20],
                    ['name' => 'Harvest', 'days' => 15],
                ],
            ],
            [
                'scientific_name' => 'Zea mays',
                'name' => 'Corn Production Cycle',
                'duration' => 100,
                'stages' => [
                    ['name' => 'Land Preparation', 'days' => 10],
                    ['name' => 'Planting and Emergence', 'days' => 10],
                    ['name' => 'Vegetative Growth', 'days' => 30],
                    ['name' => 'Tasseling and Silking', 'days' => 15],
                    ['name' => 'Kernel Development', 'days' => 25],
                    ['name' => 'Harvest', 'days' => 10],
                ],
            ],
        ] as $template) {
            $crop = Crop::where('scientific_name', $template['scientific_name'])->first();
            if (! $crop) {
                continue;
            }

            ProductionTemplate::firstOrCreate(
                ['crop_id' => $crop->id, 'name' => $template['name']],
                [
                    'crop_category_id' => $crop->crop_category_id,
                    'description' => 'Starter schedule with approximate stage durations; adjust to the variety, season, and local guidance.',
                    'stages' => $template['stages'],
                    'estimated_duration_days' => $template['duration'],
                    'is_active' => true,
                    'created_by' => $adminId,
                ],
            );
        }

        $legumeCategory = CropCategory::where('slug', 'legumes')->first();
        if ($legumeCategory) {
            ProductionTemplate::firstOrCreate(
                [
                    'crop_id' => null,
                    'crop_category_id' => $legumeCategory->id,
                    'name' => 'General Legume Production Cycle',
                ],
                [
                    'description' => 'Category-level starter stages; set durations and adapt to the selected legume crop.',
                    'stages' => [
                        ['name' => 'Land Preparation'],
                        ['name' => 'Planting'],
                        ['name' => 'Vegetative Growth'],
                        ['name' => 'Flowering and Pod Development'],
                        ['name' => 'Harvest'],
                    ],
                    'is_active' => true,
                    'created_by' => $adminId,
                ],
            );
        }
    }
}
