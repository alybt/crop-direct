<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;

class Crop extends Model
{
    use HasFactory;

    protected $table = 'crops';

    public $timestamps = false;

    protected $fillable = [
        'crop_name',
    ];

    public function cycles(): HasMany
    {
        return $this->hasMany(Cycle::class, 'crop_id');
    }
}
