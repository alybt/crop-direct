<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Support\Str;

class FarmBusiness extends Model
{
    use HasFactory;

    protected $table = 'farm_businesses';

    protected $fillable = [
        'owner_user_id',
        'business_name',
        'referral_code',
        'business_type',
        'tin_dti_number',
        'street',
        'barangay',
        'municipality',
        'province',
        'region',
        'postal_code',
        'latitude',
        'longitude',
    ];

    protected function casts(): array
    {
        return [
            'latitude' => 'decimal:7',
            'longitude' => 'decimal:7',
            'created_at' => 'datetime',
            'updated_at' => 'datetime',
        ];
    }

    protected static function booted(): void
    {
        static::creating(function (self $business): void {
            if (!$business->referral_code) {
                $business->referral_code = strtoupper(Str::random(10));
            }
        });
    }

    public function owner(): BelongsTo
    {
        return $this->belongsTo(User::class, 'owner_user_id');
    }

    public function users(): HasMany
    {
        return $this->hasMany(User::class, 'company_id');
    }

    public function branches(): HasMany
    {
        return $this->hasMany(Branch::class, 'farm_business_id');
    }

    public function plantings(): HasMany
    {
        return $this->hasMany(FarmPlanting::class, 'business_id');
    }

    public function workers(): HasMany
    {
        return $this->hasMany(Worker::class, 'business_id');
    }

    public function roleAssignments(): HasMany
    {
        return $this->hasMany(RoleUser::class, 'business_id');
    }

    public function managers(): HasMany
    {
        return $this->roleAssignments()->whereHas('role', fn ($q) => $q->where('name', 'manager'));
    }
}
