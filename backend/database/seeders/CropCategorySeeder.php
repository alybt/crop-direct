<?php

namespace Database\Seeders;

use App\Models\CropCategory;
use Illuminate\Database\Seeder;

class CropCategorySeeder extends Seeder
{
    /** Idempotent so it can be run on an existing database on its own. */
    public function run(): void
    {
        $categories = [
            ['name' => 'Fruits', 'slug' => 'fruits', 'description' => 'Tree and vine fruits sold by the kilogram.'],
            ['name' => 'Root Crops', 'slug' => 'root-crops', 'description' => 'Underground tubers and roots.'],
            ['name' => 'Legumes', 'slug' => 'legumes', 'description' => 'Beans, peanuts, and other pod crops.'],
        ];

        foreach ($categories as $category) {
            CropCategory::firstOrCreate(['slug' => $category['slug']], $category);
        }
    }
}
