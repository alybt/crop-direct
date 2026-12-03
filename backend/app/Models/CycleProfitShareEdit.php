<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class CycleProfitShareEdit extends Model
{
    protected $fillable = [
        'cycle_profit_share_id',
        'cycle_id',
        'edited_by',
        'old_values',
        'new_values',
    ];

    protected function casts(): array
    {
        return [
            'old_values' => 'array',
            'new_values' => 'array',
        ];
    }

    public function cycleProfitShare(): BelongsTo
    {
        return $this->belongsTo(CycleProfitShare::class, 'cycle_profit_share_id');
    }

    public function cycle(): BelongsTo
    {
        return $this->belongsTo(Cycle::class);
    }

    public function editor(): BelongsTo
    {
        return $this->belongsTo(User::class, 'edited_by');
    }
}
