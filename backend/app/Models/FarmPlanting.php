<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class FarmPlanting extends Model
{
    use HasFactory;

    protected $table = 'farm_plantings';

    protected $fillable = [
        'branch_id',
        'business_id',
        'crop_id',
        'cycle_id',
        'management_level_id',
        'batch_label',
        'planting_date',
        'initial_planted_count',
        'current_alive_count',
        'bearing_count',
        'area_hectares',
        'avg_canopy_diameter_m',
        'management_level',
        'management_multiplier',
        'status',
    ];

    protected function casts(): array
    {
        return [
            'planting_date' => 'date',
            'initial_planted_count' => 'integer',
            'current_alive_count' => 'integer',
            'bearing_count' => 'integer',
            'area_hectares' => 'decimal:4',
            'avg_canopy_diameter_m' => 'decimal:2',
            'management_multiplier' => 'decimal:4',
            'created_at' => 'datetime',
            'updated_at' => 'datetime',
        ];
    }

    public function branch(): BelongsTo
    {
        return $this->belongsTo(Branch::class, 'branch_id');
    }

    public function business(): BelongsTo
    {
        return $this->belongsTo(FarmBusiness::class, 'business_id');
    }

    public function crop(): BelongsTo
    {
        return $this->belongsTo(Crop::class, 'crop_id');
    }

    public function cycle(): BelongsTo
    {
        return $this->belongsTo(Cycle::class, 'cycle_id');
    }

    public function managementLevel(): BelongsTo
    {
        return $this->belongsTo(ManagementLevel::class, 'management_level_id');
    }

    public function lossLogs(): HasMany
    {
        return $this->hasMany(PlantingLossLog::class, 'planting_id');
    }

    public function yieldLogs(): HasMany
    {
        return $this->hasMany(FarmPlantingYieldLog::class, 'planting_id');
    }
}
