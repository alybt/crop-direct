<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class FarmPlantingYieldLog extends Model
{
    use HasFactory;

    protected $table = 'farm_planting_yield_logs';

    public $timestamps = false;

    protected $fillable = [
        'planting_id',
        'cycle_id',
        'calculation_model_id',
        'target_harvest_date',
        'weather_multiplier',
        'calculation_inputs',
        'predicted_yield_kg',
        'actual_yield_kg',
        'quantity_harvested_kg',
        'quantity_remaining_kg',
        'quality_grade',
        'harvested_at',
        'created_at',
    ];

    protected function casts(): array
    {
        return [
            'target_harvest_date' => 'date',
            'harvested_at' => 'date',
            'weather_multiplier' => 'decimal:4',
            'calculation_inputs' => 'array',
            'predicted_yield_kg' => 'decimal:3',
            'actual_yield_kg' => 'decimal:3',
            'quantity_harvested_kg' => 'decimal:3',
            'quantity_remaining_kg' => 'decimal:3',
            'created_at' => 'datetime',
        ];
    }

    public function planting(): BelongsTo
    {
        return $this->belongsTo(FarmPlanting::class, 'planting_id');
    }

    public function cycle(): BelongsTo
    {
        return $this->belongsTo(Cycle::class, 'cycle_id');
    }

    public function calculationModel(): BelongsTo
    {
        return $this->belongsTo(YieldCalculationModel::class, 'calculation_model_id');
    }

    public function listings(): HasMany
    {
        return $this->hasMany(Listing::class, 'yield_log_id');
    }

    public function localBuys(): HasMany
    {
        return $this->hasMany(LocalBuy::class, 'yield_log_id');
    }
}
