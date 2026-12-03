<?php

namespace App\Console\Commands;

use App\Models\Crop;
use App\Models\CropCategory;
use App\Models\CropVariety;
use Illuminate\Console\Command;
use Illuminate\Support\Str;

class ImportPlantsCsv extends Command
{
    protected $signature = 'crops:import-plants {path? : CSV path} {--limit=0 : Max rows (0=all)} {--dry-run : Parse only}';
    protected $description = 'Import crop categories/varieties/crops from plants.csv';

    public function handle(): int
    {
        $path = $this->argument('path') ?? base_path('documents/plants.csv');
        if (!is_file($path)) $path = base_path('../documents/plants.csv');
        if (!is_file($path)) { $this->error("CSV not found: {$path}"); return self::FAILURE; }

        $limit = (int) $this->option('limit');
        $dry = (bool) $this->option('dry-run');
        $fh = fopen($path, 'r');
        if (!$fh) { $this->error('Could not open CSV.'); return self::FAILURE; }

        $header = fgetcsv($fh);
        if (!$header) { $this->error('Empty CSV.'); return self::FAILURE; }
        $idx = array_flip(array_map(fn ($h) => trim((string) $h), $header));

        $createdCats = 0; $createdVars = 0; $createdCrops = 0; $seen = 0;
        $this->info("Importing from {$path}" . ($dry ? ' (dry-run)' : ''));

        while (($row = fgetcsv($fh)) !== false) {
            if ($limit > 0 && $seen >= $limit) break;
            $seen++;
            $get = function (string $key) use ($row, $idx): ?string {
                $i = $idx[$key] ?? null;
                if ($i === null || !array_key_exists($i, $row)) return null;
                $v = trim((string) $row[$i]);
                return $v === '' ? null : $v;
            };

            $common = $get('common_name');
            if (!$common) continue;
            if ($dry) continue;

            $categoryId = null;
            $category = $get('category');
            if ($category) {
                $catName = Str::title(str_replace(['-', '_'], ' ', $category));
                $cat = CropCategory::firstOrCreate(['slug' => Str::slug($catName)], ['name' => $catName, 'description' => null]);
                if ($cat->wasRecentlyCreated) $createdCats++;
                $categoryId = $cat->id;
            }

            $varietyId = null;
            $subcategory = $get('subcategory');
            if ($subcategory) {
                $varName = Str::title(str_replace(['-', '_'], ' ', $subcategory));
                $var = CropVariety::firstOrCreate(['name' => $varName], ['code' => Str::upper(Str::slug($varName, '_')), 'description' => 'Imported from plants.csv']);
                if ($var->wasRecentlyCreated) $createdVars++;
                $varietyId = $var->id;
            }

            $cropName = Str::limit($common, 100, '');
            if (!Crop::where('crop_name', $cropName)->exists()) {
                Crop::create([
                    'crop_name' => $cropName,
                    'crop_category_id' => $categoryId,
                    'crop_variety_id' => $varietyId,
                    'scientific_name' => ($s = $get('scientific_name')) ? Str::limit($s, 150, '') : null,
                    'crop_type' => 'other',
                    'harvest_model' => 'periodic',
                    'description' => ($d = $get('directions')) ? Str::limit($d, 1000, '') : null,
                    'is_active' => true,
                ]);
                $createdCrops++;
            }
        }
        fclose($fh);

        $this->info("Rows scanned: {$seen}");
        $this->info("Categories created: {$createdCats}");
        $this->info("Varieties created: {$createdVars}");
        $this->info("Crops created: {$createdCrops}");
        return self::SUCCESS;
    }
}
