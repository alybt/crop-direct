<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class DealInspection extends Model
{
    use HasFactory;

    protected $table = 'deal_inspections';

    public $timestamps = false;

    protected $fillable = [
        'deal_id',
        'arrival_date',
        'inspection_status',
        'accepted',
        'status',
        'reason',
        'damaged_kg',
        'missing_kg',
        'deduction_reason',
    ];

    protected function casts(): array
    {
        return [
            'arrival_date' => 'date',
            'accepted' => 'boolean',
            'damaged_kg' => 'decimal:2',
            'missing_kg' => 'decimal:2',
        ];
    }

    public function deductedKg(): float
    {
        return round((float) $this->damaged_kg + (float) $this->missing_kg, 2);
    }

    public function deal(): BelongsTo
    {
        return $this->belongsTo(Deal::class, 'deal_id');
    }
}
