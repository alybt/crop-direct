<?php

namespace App\Models;

use App\Support\CropCatalog;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class Crop extends Model
{
    use HasFactory;

    protected $table = 'crops';

    protected $fillable = [
        'crop_name',
        'crop_category_id',
        'scientific_name',
        'crop_type',
        'harvest_model',
    ];

    /** Category details travel with every crop in API responses. */
    protected $with = ['category'];

    protected $appends = ['category_name'];

    protected function casts(): array
    {
        return [
            'created_at' => 'datetime',
            'updated_at' => 'datetime',
        ];
    }

    protected static function booted(): void
    {
        static::creating(function (self $crop): void {
            $crop->crop_type ??= CropCatalog::TYPE_OTHER;
            $crop->harvest_model ??= CropCatalog::HARVEST_PERIODIC;
        });
    }

    public function category(): BelongsTo
    {
        return $this->belongsTo(CropCategory::class, 'crop_category_id');
    }

    public function cycles(): HasMany
    {
        return $this->hasMany(Cycle::class, 'crop_id');
    }

    public function getCategoryNameAttribute(): ?string
    {
        return $this->category?->name;
    }
}
