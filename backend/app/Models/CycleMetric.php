<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class CycleMetric extends Model
{
    use HasFactory;

    protected $table = 'cycle_metrics';

    public $timestamps = false;

    protected $fillable = [
        'cycle_id',
        'cost_per_tree',
        'yield_per_tree_kg',
        'cost_per_kg',
        'break_even_price_per_kg',
        'average_selling_price_per_kg',
        'net_income',
        'net_income_per_tree',
        'profit_margin_percentage',
    ];

    protected function casts(): array
    {
        return [
            'cost_per_tree' => 'decimal:2',
            'yield_per_tree_kg' => 'decimal:2',
            'cost_per_kg' => 'decimal:2',
            'break_even_price_per_kg' => 'decimal:2',
            'average_selling_price_per_kg' => 'decimal:2',
            'net_income' => 'decimal:2',
            'net_income_per_tree' => 'decimal:2',
            'profit_margin_percentage' => 'decimal:2',
            'created_at' => 'datetime',
        ];
    }

    public function cycle(): BelongsTo
    {
        return $this->belongsTo(Cycle::class, 'cycle_id');
    }
}
