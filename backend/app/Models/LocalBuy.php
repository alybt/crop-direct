<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class LocalBuy extends Model
{
    use HasFactory;

    protected $table = 'local_buys';

    public $timestamps = false;

    protected $fillable = [
        'stock_id',
        'quantity',
        'price_per_kg',
    ];

    protected function casts(): array
    {
        return [
            'quantity' => 'decimal:2',
            'price_per_kg' => 'decimal:2',
        ];
    }

    public function stock(): BelongsTo
    {
        return $this->belongsTo(Stock::class, 'stock_id');
    }

    public function payments(): HasMany
    {
        return $this->hasMany(Payment::class, 'deal_id_local_id');
    }
}
