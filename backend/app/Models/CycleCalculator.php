<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class CycleCalculator extends Model
{
    use HasFactory;

    protected $table = 'cycle_calculators';

    public $timestamps = false;

    protected $fillable = [
        'cycle_id',
        'desired_profit',
        'expected_yield_kg',
        'target_selling_price_per_kg',
        'projected_roi_percentage',
    ];

    protected function casts(): array
    {
        return [
            'desired_profit' => 'decimal:2',
            'expected_yield_kg' => 'decimal:2',
            'target_selling_price_per_kg' => 'decimal:2',
            'projected_roi_percentage' => 'decimal:2',
            'created_at' => 'datetime',
        ];
    }

    public function cycle(): BelongsTo
    {
        return $this->belongsTo(Cycle::class, 'cycle_id');
    }
}
