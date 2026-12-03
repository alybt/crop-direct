<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class CropMarketPrice extends Model
{
    use HasFactory;

    protected $table = 'crop_market_prices';

    protected $fillable = [
        'crop_id', 'crop_variety_id', 'crop_name', 'variety_name', 'region', 'market',
        'unit', 'min_price', 'max_price', 'avg_price', 'currency', 'source', 'price_date',
    ];

    protected function casts(): array
    {
        return [
            'min_price' => 'decimal:2',
            'max_price' => 'decimal:2',
            'avg_price' => 'decimal:2',
            'price_date' => 'date',
        ];
    }

    public function crop(): BelongsTo { return $this->belongsTo(Crop::class); }
    public function variety(): BelongsTo { return $this->belongsTo(CropVariety::class, 'crop_variety_id'); }
}
