<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class DealDelivery extends Model
{
    use HasFactory;

    protected $table = 'deal_deliveries';

    protected $fillable = [
        'deal_id',
        'trip_number',
        'quantity_kg',
        'vehicle',
        'driver',
        'departure_date',
        'arrival_date',
        'status',
        'inspection_status',
        'accepted',
        'reason',
        'notes',
        'damaged_kg',
        'missing_kg',
        'deduction_reason',
        'replaces_delivery_id',
    ];

    protected function casts(): array
    {
        return [
            'quantity_kg' => 'decimal:2',
            'damaged_kg' => 'decimal:2',
            'missing_kg' => 'decimal:2',
            'departure_date' => 'date',
            'arrival_date' => 'date',
            'accepted' => 'boolean',
        ];
    }

    /** Sira + kulang recorded for this trip. */
    public function deductedKg(): float
    {
        return round((float) $this->damaged_kg + (float) $this->missing_kg, 2);
    }

    /** Quantity that can be billed after the inspection shortfall. */
    public function billableKg(): float
    {
        return round(max(0, (float) $this->quantity_kg - $this->deductedKg()), 2);
    }

    public function deal(): BelongsTo
    {
        return $this->belongsTo(Deal::class, 'deal_id');
    }

    public function replacesDelivery(): BelongsTo
    {
        return $this->belongsTo(self::class, 'replaces_delivery_id');
    }

    public function replacements(): HasMany
    {
        return $this->hasMany(self::class, 'replaces_delivery_id');
    }
}
