<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsToMany;
use Illuminate\Database\Eloquent\Relations\HasMany;

class Role extends Model
{
    use HasFactory;

    protected $table = 'roles';

    protected $fillable = ['name'];

    public function users(): BelongsToMany
    {
        return $this->belongsToMany(User::class, 'role_user')
            ->withPivot(['status', 'business_id', 'referral_code_used', 'rejection_reason', 'reviewed_at', 'reviewed_by'])
            ->withTimestamps();
    }

    public function roleUsers(): HasMany
    {
        return $this->hasMany(RoleUser::class, 'role_id');
    }
}
