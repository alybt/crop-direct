<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\Relations\HasOne;
use Illuminate\Database\Eloquent\SoftDeletes;

class Cycle extends Model
{
    use HasFactory, SoftDeletes;

    protected $table = 'cycles';

    public $timestamps = false;

    protected $fillable = [
        'crop_id',
        'farmer_id',
        'total_puhunan',
        'status',
        'target_profit',
    ];

    protected function casts(): array
    {
        return [
            'total_puhunan' => 'decimal:2',
            'target_profit' => 'decimal:2',
            'deleted_at' => 'datetime',
        ];
    }

    public function crop(): BelongsTo
    {
        return $this->belongsTo(Crop::class, 'crop_id');
    }

    public function farmer(): BelongsTo
    {
        return $this->belongsTo(User::class, 'farmer_id');
    }

    public function calculator(): HasOne
    {
        return $this->hasOne(CycleCalculator::class, 'cycle_id');
    }

    public function expenses(): HasMany
    {
        return $this->hasMany(Expense::class, 'cycle_id');
    }

    public function results(): HasMany
    {
        return $this->hasMany(Result::class, 'cycle_id');
    }

    public function stocks(): HasMany
    {
        return $this->hasMany(Stock::class, 'cycle_id');
    }
}
