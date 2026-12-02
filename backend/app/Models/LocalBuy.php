<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class LocalBuy extends Model
{
    use HasFactory;

    protected $table = 'local_buys';

    public $timestamps = false;

    protected $fillable = [
        'stock_id',
        'yield_log_id',
        'quantity',
        'price_per_kg',
    ];

    protected function casts(): array
    {
        return [
            'quantity' => 'decimal:2',
            'price_per_kg' => 'decimal:2',
        ];
    }

    public function stock(): BelongsTo
    {
        return $this->belongsTo(Stock::class, 'stock_id');
    }

    public function yieldLog(): BelongsTo
    {
        return $this->belongsTo(FarmPlantingYieldLog::class, 'yield_log_id');
    }
}
