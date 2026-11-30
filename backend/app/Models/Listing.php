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

    public function hasAwardedOffer(): bool
    {
        return $this->offers()
            ->where(fn ($query) => $query
                ->where(fn ($award) => $award->where('status', Offer::AWARDED)->whereDoesntHave('deals'))
                ->orWhereHas('deals', fn ($deal) => $deal->where(fn ($status) => $status
                    ->whereNull('status')->orWhereNotIn('status', ['cancelled', 'returned']))))
            ->exists();
    }

    public function hideFinancialsFor(?User $viewer): self
    {
        $this->stock?->cycle?->hideFinancialsFor($viewer);

        return $this;
    }
}
