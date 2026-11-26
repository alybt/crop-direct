<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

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
    ];

    protected function casts(): array
    {
        return [
            'quantity_kg' => 'decimal:2',
            'departure_date' => 'date',
            'arrival_date' => 'date',
            'accepted' => 'boolean',
        ];
    }

    public function deal(): BelongsTo
    {
        return $this->belongsTo(Deal::class, 'deal_id');
    }
}
