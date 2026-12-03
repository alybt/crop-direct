<?php

namespace App\Models;

use App\Support\PersonalName;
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
        'company_name',
        'farm_name',
        'business_type',
        'registration_number',
        'tin',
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
        'trust_badge',
        'verification_reason',
        'invited_branch_id',
        'upgraded_to_business_at',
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
            'upgraded_to_business_at' => 'datetime',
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

    public function assignedRoles(): array
    {
        $granted = self::hasTableCached('user_role_grants')
            ? DB::table('user_role_grants')->where('user_id', $this->id)->pluck('role')->all()
            : [];

        return array_values(array_filter(array_unique([
            $this->role,
            ...$granted,
        ])));
    }

    public function activeRole(): ?string
    {
        if ($this->role === 'admin') {
            return 'admin';
        }

        $selected = $this->active_role;
        $assigned = $this->assignedRoles();

        if ($selected && in_array($selected, $assigned, true)) {
            if ($selected === 'buyer') {
                return 'buyer';
            }

            if (in_array($selected, ['farmer', 'manager', 'business_owner'], true) && $this->isApproved()) {
                return $selected;
            }
        }

        return $this->role;
    }

    /**
     * Single source of truth: uses users.verification directly so missing legacy
     * seller_applications tables never cause SQL errors.
     */
    public function sellerApproved(): bool
    {
        if (in_array($this->role, ['farmer', 'manager', 'business_owner'], true) && $this->isApproved()) {
            return true;
        }

        if (self::hasTableCached('seller_applications')) {
            return $this->sellerApplication?->status === 'approved';
        }

        return false;
    }

    public function actingAsSeller(): bool
    {
        return in_array($this->activeRole(), ['farmer', 'manager', 'business_owner'], true)
            && $this->sellerApproved();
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

    public function accountDetails(): array
    {
        $legacyApp = self::hasTableCached('seller_applications')
            ? $this->sellerApplication()->first()
            : null;

        $sellerStatus = in_array($this->role, ['farmer', 'manager', 'business_owner'], true)
            ? ($this->verification ?? 'pending')
            : ($legacyApp?->status ?? 'not_applied');

        $rejectionReason = $this->verification_reason ?? $legacyApp?->reason;

        return [
            ...$this->attributesToArray(),
            'role' => $this->activeRole(),
            'active_role' => $this->activeRole(),
            'primary_role' => $this->role,
            'assigned_roles' => $this->assignedRoles(),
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
