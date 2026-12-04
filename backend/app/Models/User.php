<?php

namespace App\Models;

use App\Support\PersonalName;
use App\Support\PersonalAddress;
use Illuminate\Database\Eloquent\Casts\Attribute;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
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
        'email',
        'phone',
        'password',
        'role',
        'verification',
        'email_verified_at',
        'phone_verified_at',
        'company_id',
        'personal_street',
        'personal_barangay',
        'personal_city_municipality',
        'personal_province',
        'personal_region',
        'personal_postal_code',
    ];

    protected $appends = [
        'company_name',
        'business_type',
        'tin_dti_number',
        'street',
        'barangay',
        'city_municipality',
        'province',
        'region',
        'postal_code',
    ];

    protected $hidden = [
        'password',
        'remember_token',
        'active_role',
        'company',
        'personal_street',
        'personal_barangay',
        'personal_city_municipality',
        'personal_province',
        'personal_region',
        'personal_postal_code',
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

    public function company(): BelongsTo
    {
        return $this->belongsTo(FarmBusiness::class, 'company_id');
    }

    protected function companyName(): Attribute
    {
        return Attribute::get(fn () => $this->company?->business_name);
    }

    protected function businessType(): Attribute
    {
        return Attribute::get(fn () => $this->company?->business_type);
    }

    protected function tinDtiNumber(): Attribute
    {
        return Attribute::get(fn () => $this->company?->tin_dti_number);
    }

    protected function street(): Attribute
    {
        return Attribute::get(fn () => $this->company?->street);
    }

    protected function barangay(): Attribute
    {
        return Attribute::get(fn () => $this->company?->barangay);
    }

    protected function cityMunicipality(): Attribute
    {
        return Attribute::get(fn () => $this->company?->municipality);
    }

    protected function province(): Attribute
    {
        return Attribute::get(fn () => $this->company?->province);
    }

    protected function region(): Attribute
    {
        return Attribute::get(fn () => $this->company?->region);
    }

    protected function postalCode(): Attribute
    {
        return Attribute::get(fn () => $this->company?->postal_code);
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
        return array_values(array_filter(array_unique([
            $this->role,
            ...DB::table('user_role_grants')->where('user_id', $this->id)->pluck('role')->all(),
        ])));
    }

    public function activeRole(): ?string
    {
        if ($this->role === 'admin') {
            return 'admin';
        }

        $selected = $this->active_role;
        if ($selected === 'buyer' && ($this->role === 'buyer' || in_array('buyer', $this->assignedRoles(), true))) {
            return 'buyer';
        }
        if ($selected === 'manager' && $this->sellerApproved() && in_array('manager', $this->assignedRoles(), true)) {
            return $selected;
        }
        if ($this->role === 'manager' && !$this->sellerApproved() && in_array('buyer', $this->assignedRoles(), true)) {
            return 'buyer';
        }

        return $this->role;
    }

    public function sellerApproved(): bool
    {
        return $this->sellerApplication?->status === 'approved';
    }

    public function actingAsSeller(): bool
    {
        return $this->activeRole() === 'manager' && $this->sellerApproved();
    }

    public function accountDetails(bool $includePersonalAddress = true): array
    {
        $this->loadMissing(['sellerApplication', 'company']);

        $details = [
            ...$this->attributesToArray(),
            'company' => $this->company?->only([
                'id',
                'business_name',
                'business_type',
                'tin_dti_number',
                'street',
                'barangay',
                'municipality',
                'province',
                'region',
                'postal_code',
            ]),
            'role' => $this->activeRole(),
            'active_role' => $this->activeRole(),
            'primary_role' => $this->role,
            'assigned_roles' => $this->assignedRoles(),
            'seller_status' => $this->sellerApplication?->status ?? 'not_applied',
            'seller_rejection_reason' => $this->sellerApplication?->reason,
        ];

        if ($includePersonalAddress) {
            $details += $this->only(array_keys(PersonalAddress::FIELDS));
        }

        return $details;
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
