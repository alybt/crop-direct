<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class Stock extends Model
{
    use HasFactory;

    protected $table = 'stocks';

    public $timestamps = false;

    protected $fillable = [
        'cycle_id',
        'quantity_harvested_kg',
        'quantity_remaining_kg',
        'quality_grade',
    ];

    protected function casts(): array
    {
        return [
            'quantity_harvested_kg' => 'decimal:2',
            'quantity_remaining_kg' => 'decimal:2',
        ];
    }

    public function cycle(): BelongsTo
    {
        return $this->belongsTo(Cycle::class, 'cycle_id');
    }

    public function localBuys(): HasMany
    {
        return $this->hasMany(LocalBuy::class, 'stock_id');
    }

    public function listings(): HasMany
    {
        return $this->hasMany(Listing::class, 'stock_id');
    }

    public function listingComponents(): HasMany
    {
        return $this->hasMany(ListingStockComponent::class, 'stock_id');
    }
}
