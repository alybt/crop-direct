<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class CropStageTemplate extends Model
{
    use HasFactory;

    protected $table = 'crop_stage_templates';

    public $timestamps = false;

    protected $fillable = [
        'crop_id',
        'stage',
        'sequence',
        'default_duration_days',
        'description',
    ];

    public function crop(): BelongsTo
    {
        return $this->belongsTo(Crop::class, 'crop_id');
    }
}
