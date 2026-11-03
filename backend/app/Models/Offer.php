<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class Offer extends Model
{
    use HasFactory;

    protected $table = 'offers';

    public $timestamps = false;

    protected $fillable = [
        'buyer_id',
        'listing_id',
        'offered_price_per_kg',
        'valid_until',
        'password',
        'role',
        'status',
        'verification',
    ];

    protected $hidden = [
        'password',
    ];

    protected function casts(): array
    {
        return [
            'offered_price_per_kg' => 'decimal:2',
            'valid_until' => 'datetime',
        ];
    }

    public function buyer(): BelongsTo
    {
        return $this->belongsTo(User::class, 'buyer_id');
    }

    public function listing(): BelongsTo
    {
        return $this->belongsTo(Listing::class, 'listing_id');
    }

    public function deals(): HasMany
    {
        return $this->hasMany(Deal::class, 'offer_id');
    }
}
