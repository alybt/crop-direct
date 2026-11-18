<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class CycleProfitShare extends Model
{
    use HasFactory;

    protected $table = 'cycle_profit_shares';

    public $timestamps = false;

    protected $fillable = [
        'cycle_id',
        'stakeholder_role',
        'share_count',
        'percentage',
        'description',
    ];

    protected function casts(): array
    {
        return [
            'share_count' => 'integer',
            'percentage' => 'decimal:2',
            'created_at' => 'datetime',
        ];
    }

    public function cycle(): BelongsTo
    {
        return $this->belongsTo(Cycle::class, 'cycle_id');
    }
}
