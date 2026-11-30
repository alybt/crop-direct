<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class ListingStockComponent extends Model
{
    protected $table = 'listing_stock_components';

    public $timestamps = false;

    protected $fillable = [
        'listing_id',
        'stock_id',
        'quantity_kg',
        'puhunan_per_kg',
    ];

    protected $hidden = [
        'puhunan_per_kg',
    ];

    protected function casts(): array
    {
        return [
            'quantity_kg' => 'decimal:2',
            'puhunan_per_kg' => 'decimal:2',
        ];
    }

    public function listing(): BelongsTo
    {
        return $this->belongsTo(Listing::class, 'listing_id');
    }

    public function stock(): BelongsTo
    {
        return $this->belongsTo(Stock::class, 'stock_id');
    }
}
