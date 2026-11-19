<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class Payment extends Model
{
    use HasFactory;

    protected $table = 'payments';

    public $timestamps = false;

    protected $fillable = [
        'deal_id_local_id',
        'payment_type',
        'amount',
        'paid_in',
        'paid_at',
        'payrex_checkout_id',
        'payrex_payment_intent_id',
        'payrex_payment_id',
        'payrex_status',
        'payment_status',
        'currency',
        'failure_reason',
    ];

    protected function casts(): array
    {
        return [
            'amount' => 'decimal:2',
            'paid_at' => 'datetime',
        ];
    }

    public function deal(): BelongsTo
    {
        return $this->belongsTo(Deal::class, 'deal_id_local_id');
    }
}
