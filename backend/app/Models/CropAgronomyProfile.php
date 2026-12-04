<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class CropAgronomyProfile extends Model
{
    use HasFactory;

    protected $table = 'crop_agronomy_profiles';

    public $timestamps = false;

    protected $fillable = [
        'crop_id',
        'crop_variety_id',
        'days_to_maturity',
        'years_to_first_bearing',
        'productive_lifespan_years',
        'row_spacing_m',
        'plant_spacing_m',
        'plants_per_hectare',
        'min_yield_kg_per_plant_year',
        'max_yield_kg_per_plant_year',
        'min_yield_kg_per_ha',
        'max_yield_kg_per_ha',
        'yield_reference_summary',
        'min_temp_c',
        'max_temp_c',
        'min_rainfall_mm',
        'max_rainfall_mm',
        'min_altitude_m',
        'max_altitude_m',
        'soil_ph_min',
        'soil_ph_max',
        'soil_types',
        'sunlight',
        'water_requirement',
        'planting_months',
        'harvest_months',
        'propagation_methods',
        'notes',
    ];

    protected function casts(): array
    {
        return [
            'years_to_first_bearing' => 'decimal:2',
            'row_spacing_m' => 'decimal:2',
            'plant_spacing_m' => 'decimal:2',
            'min_yield_kg_per_plant_year' => 'decimal:3',
            'max_yield_kg_per_plant_year' => 'decimal:3',
            'min_yield_kg_per_ha' => 'decimal:3',
            'max_yield_kg_per_ha' => 'decimal:3',
            'yield_reference_summary' => 'array',
            'min_temp_c' => 'decimal:2',
            'max_temp_c' => 'decimal:2',
            'soil_ph_min' => 'decimal:2',
            'soil_ph_max' => 'decimal:2',
            'soil_types' => 'array',
            'planting_months' => 'array',
            'harvest_months' => 'array',
            'propagation_methods' => 'array',
        ];
    }

    public function crop(): BelongsTo
    {
        return $this->belongsTo(Crop::class, 'crop_id');
    }

    public function variety(): BelongsTo
    {
        return $this->belongsTo(CropVariety::class, 'crop_variety_id');
    }
}
