<?php

namespace App\Models;

use App\Support\PersonalName;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\Relations\HasOne;
use Illuminate\Database\Eloquent\SoftDeletes;
use Illuminate\Foundation\Auth\User as Authenticatable;
use Illuminate\Notifications\Notifiable;
use Illuminate\Support\Facades\DB;
use Laravel\Sanctum\HasApiTokens;

class User extends Authenticatable
{
    use HasApiTokens, HasFactory, Notifiable, SoftDeletes;

    protected $table = 'users';

    public $timestamps = false;

    protected $fillable = [
        'first_name',
        'middle_name',
        'last_name',
        'birthdate',
        'company_name',
        'business_type',
        'tin_dti_number',
        'street',
        'barangay',
        'city_municipality',
        'province',
        'region',
        'postal_code',
        'email',
        'phone',
        'password',
        'role',
        'verification',
        'email_verified_at',
        'phone_verified_at',
    ];

    protected $hidden = [
        'password',
        'remember_token',
        'active_role',
    ];

    protected function casts(): array
    {
        return [
            'password' => 'hashed',
            'birthdate' => 'date',
            'deleted_at' => 'datetime',
            'email_verified_at' => 'datetime',
            'phone_verified_at' => 'datetime',
        ];
    }

    public function getFullNameAttribute(): string
    {
        return PersonalName::join($this->first_name, $this->middle_name, $this->last_name);
    }

    public function documents(): HasMany
    {
        return $this->hasMany(Document::class, 'user_id');
    }

    public function sellerApplication(): HasOne
    {
        return $this->hasOne(SellerApplication::class);
    }

    public function assignedRoles(): array
    {
        $roles = [
            $this->role,
            ...DB::table('user_role_grants')->where('user_id', $this->id)->pluck('role')->all(),
        ];

        if ($this->canOperateAsSoleProprietor()) {
            $roles = [...$roles, 'buyer', 'manager'];
        }

        return array_values(array_filter(array_unique($roles)));
    }

    public function availableRoles(): array
    {
        if ($this->canOperateAsSoleProprietor()) {
            return ['business_owner', 'buyer', 'manager'];
        }

        if ($this->role === 'manager' && !$this->sellerApproved()
            && in_array('buyer', $this->assignedRoles(), true)) {
            return ['buyer'];
        }

        if (in_array($this->role, ['buyer', 'manager'], true)
            && $this->sellerApproved()
            && empty(array_diff(['buyer', 'manager'], $this->assignedRoles()))) {
            return ['buyer', 'manager'];
        }

        return [$this->role];
    }

    public function activeRole(): ?string
    {
        if ($this->role === 'admin') {
            return 'admin';
        }

        $selected = $this->active_role;
        if ($selected !== null && in_array($selected, $this->availableRoles(), true)) {
            return $selected;
        }
        if ($this->role === 'manager' && !$this->sellerApproved() && in_array('buyer', $this->assignedRoles(), true)) {
            return 'buyer';
        }

        return $this->role;
    }

    public function canOperateAsSoleProprietor(): bool
    {
        return $this->role === 'business_owner'
            && $this->verification === 'verified'
            && strcasecmp(trim((string) $this->business_type), 'Sole Proprietorship') === 0;
    }

    public function sellerApproved(): bool
    {
        return $this->sellerApplication?->status === 'approved';
    }

    public function canSell(): bool
    {
        return $this->canOperateAsSoleProprietor()
            || ($this->sellerApproved() && in_array('manager', $this->assignedRoles(), true));
    }

    public function actingAsSeller(): bool
    {
        return $this->activeRole() === 'manager' && $this->canSell();
    }

    public function accountDetails(): array
    {
        $this->loadMissing('sellerApplication');

        return [
            ...$this->attributesToArray(),
            'role' => $this->activeRole(),
            'active_role' => $this->activeRole(),
            'primary_role' => $this->role,
            'assigned_roles' => $this->assignedRoles(),
            'available_roles' => $this->availableRoles(),
            'can_sell' => $this->canSell(),
            'seller_status' => $this->sellerApplication?->status ?? 'not_applied',
            'seller_rejection_reason' => $this->sellerApplication?->reason,
        ];
    }

    public function cycles(): HasMany
    {
        return $this->hasMany(Cycle::class, 'farmer_id');
    }

    public function farmBusinesses(): HasMany
    {
        return $this->hasMany(FarmBusiness::class, 'owner_user_id');
    }

    public function roles(): \Illuminate\Database\Eloquent\Relations\BelongsToMany
    {
        return $this->belongsToMany(Role::class, 'role_user')
            ->withPivot(['status', 'business_id', 'referral_code_used', 'rejection_reason', 'reviewed_at', 'reviewed_by'])
            ->withTimestamps();
    }

    public function roleAssignments(): HasMany
    {
        return $this->hasMany(RoleUser::class, 'user_id');
    }

    public function hasApprovedRole(string $role, ?int $businessId = null): bool
    {
        return $this->roleAssignments()
            ->whereHas('role', fn ($q) => $q->where('name', $role))
            ->where('status', 'approved')
            ->when($businessId !== null, fn ($q) => $q->where('business_id', $businessId))
            ->exists();
    }

    /** Manager accounts this business owner created. */
    public function createdManagers(): HasMany
    {
        return $this->hasMany(User::class, 'created_by_owner_id');
    }

    /** Branches this user owns as a business owner. */
    public function ownedBranches(): HasMany
    {
        return $this->hasMany(Branch::class, 'owner_id');
    }

    /** Branches this user leads as a branch manager. */
    public function managedBranches(): HasMany
    {
        return $this->hasMany(Branch::class, 'manager_id');
    }

    public function offers(): HasMany
    {
        return $this->hasMany(Offer::class, 'buyer_id');
    }

    public function sentChats(): HasMany
    {
        return $this->hasMany(Chat::class, 'from_id');
    }

    public function receivedChats(): HasMany
    {
        return $this->hasMany(Chat::class, 'to_id');
    }

    public function trustedDevices(): HasMany
    {
        return $this->hasMany(TrustedDevice::class);
    }
}
