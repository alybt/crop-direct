<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class Refund extends Model
{
    use HasFactory;

    protected $table = 'refunds';

    protected $fillable = [
        'deal_id',
        'amount',
        'refund_type',
        'refund_percentage',
        'status',
        'reason',
        'requested_at',
        'refunded_at',
        'refund_note',
        'payrex_refund_id',
        'payrex_status',
    ];

    protected function casts(): array
    {
        return [
            'amount' => 'decimal:2',
            'refund_percentage' => 'decimal:2',
            'requested_at' => 'datetime',
            'refunded_at' => 'datetime',
        ];
    }

    public function deal(): BelongsTo
    {
        return $this->belongsTo(Deal::class, 'deal_id');
    }
}
