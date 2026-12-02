<?php

namespace App\Models;

use App\Support\CropCatalog;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\BelongsToMany;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\Relations\HasOne;

class Crop extends Model
{
    use HasFactory;

    protected $table = 'crops';

    protected $fillable = [
        'crop_name',
        'crop_category_id',
        'crop_variety_id',
        'calculation_model_id',
        'scientific_name',
        'local_name',
        'family',
        'crop_type',
        'harvest_model',
        'growth_habit',
        'life_cycle',
        'description',
        'image_path',
        'is_active',
    ];

    protected $with = ['category', 'variety', 'agronomyProfile'];

    protected $appends = ['category_name', 'crop_name'];

    protected function casts(): array
    {
        return [
            'is_active' => 'boolean',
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

    public function variety(): BelongsTo
    {
        return $this->belongsTo(CropVariety::class, 'crop_variety_id');
    }

    public function calculationModel(): BelongsTo
    {
        return $this->belongsTo(YieldCalculationModel::class, 'calculation_model_id');
    }

    public function agronomyProfile(): HasOne
    {
        return $this->hasOne(CropAgronomyProfile::class, 'crop_id');
    }

    public function stageTemplates(): HasMany
    {
        return $this->hasMany(CropStageTemplate::class, 'crop_id');
    }

    public function pestsDiseases(): BelongsToMany
    {
        return $this->belongsToMany(PestDisease::class, 'crop_pest_disease', 'crop_id', 'pest_disease_id')
            ->withPivot(['severity', 'notes']);
    }

    public function cycles(): HasMany
    {
        return $this->hasMany(Cycle::class, 'crop_id');
    }

    public function plantings(): HasMany
    {
        return $this->hasMany(FarmPlanting::class, 'crop_id');
    }

    public function getCategoryNameAttribute(): ?string
    {
        return $this->category?->name;
    }

    public function getCropNameAttribute($value = null): ?string
    {
        if (is_string($value) && trim($value) !== '') {
            return $value;
        }
        return $this->variety?->name ?? $value;
    }
}
