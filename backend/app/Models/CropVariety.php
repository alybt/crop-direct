<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class CropVariety extends Model
{
    use HasFactory;

    protected $table = 'crop_varieties';

    protected $fillable = [
        'created_by',
        'name',
        'type',
        'code',
        'description',
    ];

    public function creator(): BelongsTo
    {
        return $this->belongsTo(User::class, 'created_by');
    }

    public function crops(): HasMany
    {
        return $this->hasMany(Crop::class, 'crop_variety_id');
    }
}
