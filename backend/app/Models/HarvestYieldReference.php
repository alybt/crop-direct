<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class HarvestYieldReference extends Model
{
    use HasFactory;

    protected $fillable = [
        'crop_id', 'crop_variety_id', 'crop_name', 'variety_name', 'region', 'season',
        'min_yield', 'max_yield', 'avg_yield', 'yield_unit', 'source',
        'is_validated', 'validated_by', 'validated_at', 'notes',
    ];

    protected function casts(): array
    {
        return [
            'min_yield' => 'decimal:2',
            'max_yield' => 'decimal:2',
            'avg_yield' => 'decimal:2',
            'is_validated' => 'boolean',
            'validated_at' => 'datetime',
        ];
    }

    public function crop(): BelongsTo { return $this->belongsTo(Crop::class); }
    public function variety(): BelongsTo { return $this->belongsTo(CropVariety::class, 'crop_variety_id'); }
    public function validator(): BelongsTo { return $this->belongsTo(User::class, 'validated_by'); }
}
