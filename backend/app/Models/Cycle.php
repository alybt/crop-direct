<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\BelongsToMany;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\Relations\HasOne;
use Illuminate\Database\Eloquent\SoftDeletes;

class Cycle extends Model
{
    public function hideFinancialsFor(?User $viewer): void
    {
        if ($viewer?->activeRole() !== 'admin' && !($viewer?->id === $this->farmer_id && $viewer?->actingAsSeller())) {
            $this->makeHidden(['total_puhunan', 'target_profit', 'calculator', 'expenses']);
        }
    }

    use HasFactory, SoftDeletes;

    protected $table = 'cycles';

    public $timestamps = false;

    protected $fillable = [
        'farm_planting_id',
        'branch_id',
        'crop_id',
        'farmer_id',
        'tree_count',
        'total_puhunan',
        'status',
        'target_profit',
        'length_days',
        'starting_date',
        'end_date',
        'stage',
        'date_from',
        'date_to',
    ];

    protected function casts(): array
    {
        return [
            'tree_count' => 'integer',
            'total_puhunan' => 'decimal:2',
            'target_profit' => 'decimal:2',
            'length_days' => 'integer',
            'starting_date' => 'date',
            'end_date' => 'date',
            'date_from' => 'date',
            'date_to' => 'date',
            'deleted_at' => 'datetime',
        ];
    }

    public function getDurationDaysAttribute(): ?int
    {
        if ($this->date_from && $this->date_to) {
            return (int) $this->date_from->diffInDays($this->date_to);
        }
        return null;
    }

    public function farmPlanting(): BelongsTo
    {
        return $this->belongsTo(FarmPlanting::class, 'farm_planting_id');
    }

    public function crop(): BelongsTo
    {
        return $this->belongsTo(Crop::class, 'crop_id');
    }

    /**
     * Crops carried by this cycle, each with its own tree/plant quantity on
     * the pivot. The legacy `crop()` relation stays for older clients.
     */
    public function crops(): BelongsToMany
    {
        return $this->belongsToMany(Crop::class, 'cycle_crop', 'cycle_id', 'crop_id')
            ->withPivot('quantity')
            ->withTimestamps();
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

    public function productionStages(): HasMany
    {
        return $this->hasMany(ProductionStage::class);
    }

    public function results(): HasMany
    {
        return $this->hasMany(Result::class, 'cycle_id');
    }

    public function stocks(): HasMany
    {
        return $this->hasMany(Stock::class, 'cycle_id');
    }

    public function yieldLogs(): HasMany
    {
        return $this->hasMany(FarmPlantingYieldLog::class, 'cycle_id');
    }

    public function metrics(): HasMany
    {
        return $this->hasMany(CycleMetric::class, 'cycle_id');
    }

    public function profitShares(): HasMany
    {
        return $this->hasMany(CycleProfitShare::class, 'cycle_id');
    }
}
