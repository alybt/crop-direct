<?php

namespace App\Models;

use App\Support\PersonalName;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Support\Str;

class Worker extends Model
{
    use HasFactory;

    protected $table = 'workers';

    public $timestamps = false;

    protected $fillable = [
        'name',
        'first_name',
        'middle_name',
        'last_name',
        'salary',
    ];

    protected static function booted(): void
    {
        static::saving(function (Worker $worker): void {
            if ($worker->isDirty(['first_name', 'middle_name', 'last_name'])) {
                $worker->name = PersonalName::join($worker->first_name, $worker->middle_name, $worker->last_name);
            } elseif ($worker->isDirty('name')) {
                $parts = preg_split('/\s+/u', Str::trim($worker->name), 2, PREG_SPLIT_NO_EMPTY);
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
        ];
    }

    public function getNameAttribute(string $name): string
    {
        return PersonalName::join($name);
    }

    public function expenses(): HasMany
    {
        return $this->hasMany(Expense::class, 'worker_id');
    }
}
