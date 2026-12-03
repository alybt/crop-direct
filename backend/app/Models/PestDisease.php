<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsToMany;

class PestDisease extends Model
{
    use HasFactory;

    protected $table = 'pests_diseases';

    public $timestamps = false;

    protected $fillable = [
        'name',
        'scientific_name',
        'category',
        'symptoms',
        'prevention',
        'treatment',
        'image_path',
    ];

    public function crops(): BelongsToMany
    {
        return $this->belongsToMany(Crop::class, 'crop_pest_disease', 'pest_disease_id', 'crop_id')
            ->withPivot(['severity', 'notes']);
    }
}
