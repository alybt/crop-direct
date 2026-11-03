<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class Adjustment extends Model
{
    use HasFactory;

    protected $table = 'adjustments';

    public $timestamps = false;

    protected $fillable = [
        'deal_id',
        'original_price',
        'revised_price',
        'reason',
    ];

    protected function casts(): array
    {
        return [
            'original_price' => 'decimal:2',
            'revised_price' => 'decimal:2',
        ];
    }

    public function deal(): BelongsTo
    {
        return $this->belongsTo(Deal::class, 'deal_id');
    }
}
