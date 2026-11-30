<?php

namespace App\Models;

use Carbon\CarbonImmutable;
use Illuminate\Database\Eloquent\Model;

class ProductionStage extends Model
{
    public const ORDER = ['planning', 'flowering', 'fruit_development', 'bagging', 'maintenance', 'harvest'];

    public const TIMEZONE = 'Asia/Manila';

    protected $fillable = ['stage', 'start_date', 'estimated_duration_days', 'actual_end_date', 'revisions'];

    protected $hidden = ['revisions'];

    protected $appends = ['expected_end_date', 'actual_duration_days', 'schedule_variance_days', 'status'];

    protected function casts(): array
    {
        return [
            'start_date' => 'immutable_date:Y-m-d',
            'estimated_duration_days' => 'integer',
            'actual_end_date' => 'immutable_date:Y-m-d',
            'revisions' => 'array',
        ];
    }

    public function getExpectedEndDateAttribute(): string
    {
        return $this->start_date->addDays($this->estimated_duration_days - 1)->toDateString();
    }

    public function getActualDurationDaysAttribute(): ?int
    {
        return $this->actual_end_date ? (int) $this->start_date->diffInDays($this->actual_end_date) + 1 : null;
    }

    public function getScheduleVarianceDaysAttribute(): ?int
    {
        return $this->actual_end_date
            ? (int) CarbonImmutable::parse($this->expected_end_date)->diffInDays($this->actual_end_date)
            : null;
    }

    public function getStatusAttribute(): string
    {
        if ($this->actual_end_date) {
            return 'completed';
        }

        return $this->expected_end_date < self::today() ? 'overdue' : 'in_progress';
    }

    public static function today(): string
    {
        return now(self::TIMEZONE)->toDateString();
    }
}
