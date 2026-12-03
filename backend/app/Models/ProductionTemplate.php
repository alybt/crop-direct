<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class ProductionTemplate extends Model
{
    use HasFactory;

    protected $fillable = [
        'crop_id', 'crop_category_id', 'name', 'description', 'stages',
        'estimated_duration_days', 'is_active', 'created_by',
    ];

    protected function casts(): array
    {
        return ['stages' => 'array', 'is_active' => 'boolean'];
    }

    public function crop(): BelongsTo { return $this->belongsTo(Crop::class); }
    public function category(): BelongsTo { return $this->belongsTo(CropCategory::class, 'crop_category_id'); }
    public function creator(): BelongsTo { return $this->belongsTo(User::class, 'created_by'); }
}
