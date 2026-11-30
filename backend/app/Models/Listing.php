<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class Listing extends Model
{
    use HasFactory;

    protected $table = 'listings';

    public $timestamps = false;

    protected $fillable = [
        'stock_id',
        'quantity_kg',
        'asking_price_per_kg',
        'is_transportation_avail',
        'status',
    ];

    protected function casts(): array
    {
        return [
            'quantity_kg' => 'decimal:2',
            'asking_price_per_kg' => 'decimal:2',
            'is_transportation_avail' => 'boolean',
        ];
    }

    public function stock(): BelongsTo
    {
        return $this->belongsTo(Stock::class, 'stock_id');
    }

    public function offers(): HasMany
    {
        return $this->hasMany(Offer::class, 'listing_id');
    }

    public function components(): HasMany
    {
        return $this->hasMany(ListingStockComponent::class, 'listing_id');
    }

    public function exposePuhunanTo(?User $viewer): self
    {
        if (! $viewer || ! $this->relationLoaded('components')) {
            return $this;
        }

        $this->loadMissing('stock.cycle');
        if ($viewer->role === 'admin' || (int) $this->stock?->cycle?->farmer_id === (int) $viewer->id) {
            $this->components->each->makeVisible('puhunan_per_kg');
        }

        return $this;
    }
}
