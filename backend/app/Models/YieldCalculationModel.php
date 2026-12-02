<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;

class YieldCalculationModel extends Model
{
    use HasFactory;

    protected $table = 'yield_calculation_models';

    protected $fillable = [
        'code',
        'name',
        'description',
        'required_inputs',
        'formula_config',
    ];

    protected function casts(): array
    {
        return [
            'required_inputs' => 'array',
            'formula_config' => 'array',
        ];
    }

    public function crops(): HasMany
    {
        return $this->hasMany(Crop::class, 'calculation_model_id');
    }

    public function yieldLogs(): HasMany
    {
        return $this->hasMany(FarmPlantingYieldLog::class, 'calculation_model_id');
    }
}
