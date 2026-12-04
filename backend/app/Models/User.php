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
use Illuminate\Support\Facades\Schema;
use Laravel\Sanctum\HasApiTokens;

class User extends Authenticatable
{
    use HasApiTokens, HasFactory, Notifiable, SoftDeletes;

    protected $table = 'users';

    public $timestamps = false;

    /** @var array<string, bool> */
    private static array $tableExists = [];

    protected $fillable = [
        'first_name',
        'middle_name',
        'last_name',
        'birthdate',
        'farm_name',
        'registration_number',
        'tin',
        'email',
        'phone',
        'password',
        'role',
        'verification',
        'trust_badge',
        'verification_reason',
        'invited_branch_id',
        'upgraded_to_business_at',
        'created_by_owner_id',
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
            'upgraded_to_business_at' => 'datetime',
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

    public function invitedBranch(): BelongsTo
    {
        return $this->belongsTo(Branch::class, 'invited_branch_id');
    }

    public function sellerApplication(): HasOne
    {
        return $this->hasOne(SellerApplication::class);
    }

    public function isApproved(): bool
    {
        return in_array($this->verification, ['approved', 'verified'], true);
    }

    public function isPending(): bool
    {
        return $this->verification === 'pending';
    }

    public function isRejected(): bool
    {
        return $this->verification === 'rejected';
    }

    public function isUnverified(): bool
    {
        return $this->verification === 'unverified';
    }

    public function hasRegistrationDocuments(): bool
    {
        $documents = $this->documents()->whereNotNull('file_path')->whereIn('status', ['pending', 'approved']);

        return (clone $documents)->whereIn('document_category', ['valid_id', 'backup_proof'])->exists()
            && ($this->role !== 'business_owner' || $documents->where('document_category', 'business_paper')->exists());
    }

    public function hasVerifiedContact(): bool
    {
        return $this->email_verified_at !== null || $this->phone_verified_at !== null;
    }

    /**
     * True when an approved solo Farmer / Seller has submitted business papers
     * or alternative proof to upgrade into Business Owner ("with managers") mode.
     */
    public function hasPendingBusinessUpgrade(): bool
    {
        if ($this->role !== 'farmer' || ! $this->isApproved()) {
            return false;
        }

        if ($this->relationLoaded('documents')) {
            return $this->documents->contains(
                fn (Document $doc) => in_array($doc->document_category, ['business_paper', 'alternative_proof'], true)
                    && ($doc->status ?? 'pending') === 'pending',
            );
        }

        return $this->documents()
            ->whereIn('document_category', ['business_paper', 'alternative_proof'])
            ->where('status', 'pending')
            ->exists();
    }

    public function activeManagedBranch(): ?Branch
    {
        $this->loadMissing('sellerApplication');
        if ($this->sellerApplication?->status === 'revoked') {
            return null;
        }

        if ($this->invited_branch_id !== null && ! $this->isApproved()) {
            return null;
        }

        $branch = $this->managedBranches()
            ->with(['owner', 'farmBusiness'])
            ->where(fn ($query) => $query->whereNull('status')->orWhere('status', 'active'))
            ->first();

        if (! $branch) {
            return null;
        }

        $owner = $branch->owner;
        if ($owner?->role !== 'business_owner' || ! $owner->isApproved()) {
            return null;
        }

        if ((int) $branch->farmBusiness?->owner_user_id !== (int) $branch->owner_id) {
            return null;
        }

        return $branch;
    }

    public function hasActiveManagedBranch(): bool
    {
        return $this->activeManagedBranch() !== null;
    }

    public function assignedRoles(): array
    {
        $granted = self::hasTableCached('user_role_grants')
            ? DB::table('user_role_grants')->where('user_id', $this->id)->pluck('role')->all()
            : [];

        $roles = [$this->role, ...$granted];
        if ($this->hasActiveManagedBranch()) {
            $roles[] = 'manager';
        }

        return array_values(array_filter(array_unique($roles)));
    }

    public function activeRole(): ?string
    {
        if ($this->role === 'admin') {
            return 'admin';
        }

        $selected = $this->active_role;
        $assigned = $this->assignedRoles();
        $hasManagedBranch = $this->hasActiveManagedBranch();

        if ($selected && in_array($selected, $assigned, true)) {
            if ($selected === 'buyer') {
                return 'buyer';
            }

            if ($selected === 'manager' && ($hasManagedBranch || $this->sellerApproved())) {
                return 'manager';
            }
        }

        if ($hasManagedBranch) {
            return 'manager';
        }

        if ($this->role === 'manager' && ! $this->sellerApproved() && in_array('buyer', $assigned, true)) {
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

    /**
     * A solo Farmer / Seller can set up their farm and costs while Pending,
     * but cannot list or sell crops until Approved.
     */
    public function canManageFarmSetup(): bool
    {
        if ($this->activeRole() === 'farmer') {
            return $this->isApproved() || $this->isPending();
        }

        return $this->actingAsSeller();
    }

    public function formattedAddress(): ?string
    {
        $parts = array_values(array_filter([
            $this->street,
            $this->barangay,
            $this->city_municipality,
            $this->province,
            $this->region,
            $this->postal_code,
        ], fn ($part) => is_string($part) && trim($part) !== ''));

        return $parts !== [] ? implode(', ', $parts) : null;
    }

    public function accountDetails(bool $includePersonalAddress = true): array
    {
        $this->loadMissing(['sellerApplication', 'company']);
        $managedBranch = $this->activeManagedBranch();
        $rejectionReason = $this->verification_reason ?? $this->sellerApplication?->reason;
        $sellerStatus = $this->sellerApplication?->status ?? 'not_applied';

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
            'managed_branch_id' => $managedBranch?->id,
            'managed_branch_name' => $managedBranch?->name,
            'managed_branch_can_sell' => (bool) ($managedBranch?->manager_can_sell ?? false),
            'verification_status' => $this->verification,
            'verification_reason' => $rejectionReason,
            'trust_badge' => $this->resolvedTrustBadge(),
            'contact_verified' => $this->hasVerifiedContact(),
            'onboarding_complete' => ! $this->isUnverified(),
            'upgrade_requested' => $this->hasPendingBusinessUpgrade(),
            // Backward-compatible fields for existing frontend consumers:
            'seller_status' => $sellerStatus,
            'seller_rejection_reason' => $rejectionReason,
        ];

        if ($includePersonalAddress) {
            $details += $this->only(array_keys(PersonalAddress::FIELDS));
        }

        return $details;
    }

    public function resolvedTrustBadge(): ?string
    {
        if (! $this->isApproved()) {
            return null;
        }

        if ($this->trust_badge) {
            return $this->trust_badge;
        }

        return match ($this->role) {
            'business_owner' => 'business_verified',
            'farmer', 'manager' => 'id_verified',
            default => null,
        };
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

    private static function hasTableCached(string $table): bool
    {
        if (! array_key_exists($table, self::$tableExists)) {
            self::$tableExists[$table] = Schema::hasTable($table);
        }

        return self::$tableExists[$table];
    }
}