<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class YieldForecastSetting extends Model
{
    protected $fillable = [
        'enabled',
        'minimum_trend_records',
    ];

    protected function casts(): array
    {
        return [
            'enabled' => 'boolean',
            'minimum_trend_records' => 'integer',
        ];
    }
}
