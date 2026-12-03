<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class PlantingLossLog extends Model
{
    use HasFactory;

    protected $table = 'planting_loss_logs';

    public $timestamps = false;

    protected $fillable = [
        'planting_id',
        'recorded_by',
        'pest_disease_id',
        'loss_category',
        'loss_date',
        'lost_count',
        'loss_reason',
        'specific_issue',
        'other_cause',
        'action_taken',
        'created_at',
    ];

    protected function casts(): array
    {
        return [
            'loss_date' => 'date',
            'lost_count' => 'integer',
            'created_at' => 'datetime',
        ];
    }

    public function planting(): BelongsTo
    {
        return $this->belongsTo(FarmPlanting::class, 'planting_id');
    }

    public function recorder(): BelongsTo
    {
        return $this->belongsTo(User::class, 'recorded_by');
    }

    public function pestDisease(): BelongsTo
    {
        return $this->belongsTo(PestDisease::class, 'pest_disease_id');
    }
}
