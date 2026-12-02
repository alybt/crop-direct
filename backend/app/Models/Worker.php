<?php

namespace App\Models;

use App\Support\PersonalName;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Support\Str;

class Worker extends Model
{
    use HasFactory;

    protected $table = 'workers';

    protected $fillable = [
        'business_id',
        'branch_id',
        'name',
        'first_name',
        'middle_name',
        'last_name',
        'role_title',
        'salary',
        'status',
    ];

    protected static function booted(): void
    {
        static::saving(function (Worker $worker): void {
            if ($worker->isDirty(['first_name', 'middle_name', 'last_name'])) {
                $worker->name = PersonalName::join($worker->first_name, $worker->middle_name, $worker->last_name);
            } elseif ($worker->isDirty('name')) {
                $parts = preg_split('/\s+/u', Str::trim((string) $worker->name), 2, PREG_SPLIT_NO_EMPTY);
                $worker->first_name = $parts[0] ?? null;
                $worker->last_name = $parts[1] ?? null;
                if ($worker->middle_name !== null) {
                    $worker->middle_name = null;
                }
            }
        });
    }

    protected function casts(): array
    {
        return [
            'salary' => 'decimal:2',
            'created_at' => 'datetime',
            'updated_at' => 'datetime',
        ];
    }

    public function getNameAttribute(string $name): string
    {
        return PersonalName::join($name);
    }

    public function business(): BelongsTo
    {
        return $this->belongsTo(FarmBusiness::class, 'business_id');
    }

    public function branch(): BelongsTo
    {
        return $this->belongsTo(Branch::class, 'branch_id');
    }

    public function expenses(): HasMany
    {
        return $this->hasMany(Expense::class, 'worker_id');
    }
}
