<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\Relations\HasOne;

class Deal extends Model
{
    use HasFactory;

    protected $table = 'deals';

    public $timestamps = false;

    protected $fillable = [
        'offer_id',
        'agreed_price_per_kg',
        'agree_price_per_kg',
        'delivery_date',
        'status',
        'cancellation_reason',
    ];

    protected function casts(): array
    {
        return [
            'agreed_price_per_kg' => 'decimal:2',
            'agree_price_per_kg' => 'decimal:2',
            'delivery_date' => 'date',
        ];
    }

    public function offer(): BelongsTo
    {
        return $this->belongsTo(Offer::class, 'offer_id');
    }

    public function adjustments(): HasMany
    {
        return $this->hasMany(Adjustment::class, 'deal_id');
    }

    public function dealInspections(): HasMany
    {
        return $this->hasMany(DealInspection::class, 'deal_id');
    }

    public function payments(): HasMany
    {
        return $this->hasMany(Payment::class, 'deal_id_local_id');
    }

    public function refund(): HasOne
    {
        return $this->hasOne(Refund::class, 'deal_id');
    }
}
