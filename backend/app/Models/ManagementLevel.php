<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;

class ManagementLevel extends Model
{
    use HasFactory;

    protected $table = 'management_levels';

    public $timestamps = false;

    protected $fillable = [
        'code',
        'name',
        'multiplier',
        'description',
    ];

    protected function casts(): array
    {
        return [
            'multiplier' => 'decimal:4',
        ];
    }

    public function plantings(): HasMany
    {
        return $this->hasMany(FarmPlanting::class, 'management_level_id');
    }
}
