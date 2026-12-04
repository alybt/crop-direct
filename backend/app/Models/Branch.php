<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class Branch extends Model
{
    use HasFactory;

    protected $table = 'branches';

    protected $fillable = [
        'farm_business_id',
        'owner_id',
        'manager_id',
        'name',
        'address',
        'status',
        'invitation_code',
        'invitation_expires_at',
    ];

    protected function casts(): array
    {
        return [
            'manager_can_sell' => 'boolean',
            'invitation_expires_at' => 'datetime',
            'created_at' => 'datetime',
            'updated_at' => 'datetime',
        ];
    }

    public function isActive(): bool
    {
        return ($this->status ?? 'active') === 'active';
    }

    public function farmBusiness(): BelongsTo
    {
        return $this->belongsTo(FarmBusiness::class, 'farm_business_id');
    }

    public function owner(): BelongsTo
    {
        return $this->belongsTo(User::class, 'owner_id');
    }

    public function manager(): BelongsTo
    {
        return $this->belongsTo(User::class, 'manager_id');
    }

    public function plantings(): HasMany
    {
        return $this->hasMany(FarmPlanting::class, 'branch_id');
    }

    /** Managers who signed up with this branch's invitation code and await owner approval. */
    public function pendingManagers(): HasMany
    {
        return $this->hasMany(User::class, 'invited_branch_id')
            ->where('role', 'manager')
            ->where('verification', 'pending');
    }

    /** Generate an uppercase, unambiguous invitation code like CD-A7K2-9M4P. */
    public static function generateUniqueInvitationCode(): string
    {
        $alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
        $maxIndex = strlen($alphabet) - 1;

        do {
            $partA = '';
            $partB = '';
            for ($i = 0; $i < 4; $i++) {
                $partA .= $alphabet[random_int(0, $maxIndex)];
                $partB .= $alphabet[random_int(0, $maxIndex)];
            }
            $code = "CD-{$partA}-{$partB}";
        } while (self::where('invitation_code', $code)->exists());

        return $code;
    }
}