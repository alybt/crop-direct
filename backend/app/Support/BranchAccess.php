<?php

namespace App\Support;

use App\Models\Branch;
use App\Models\User;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\Request;

class BranchAccess
{
    public static function scopeCycleRelation(Builder $query, Request $request, string $relation): void
    {
        if ($branchId = $request->attributes->get('authorized_branch_id')) {
            $query->whereHas($relation, fn ($cycle) => $cycle->where('branch_id', $branchId));
        } elseif ($sellerId = $request->attributes->get('seller_id')) {
            $query->whereHas($relation, fn ($cycle) => $cycle->whereNull('branch_id')->where('farmer_id', $sellerId));
        }
    }

    public static function requireSeller(User $user, int $branchId, bool $lock = false): Branch
    {
        $branch = self::requireOperator($user, $branchId, $lock);
        if ($lock) {
            $user = User::query()->lockForUpdate()->findOrFail($user->id);
            $user->setRelation('sellerApplication', $user->sellerApplication()->lockForUpdate()->first());
        }
        abort_unless(self::canSell($user, $branch), 403, 'Selling requires platform approval and authority for this branch.');

        return $branch;
    }

    public static function canSell(?User $user, Branch $branch): bool
    {
        if (! $user || ! $user->sellerApproved() || ! self::canOperate($user, $branch)) {
            return false;
        }

        $ownerCanSell = $user->role === 'business_owner'
            && $user->isApproved()
            && $user->id === (int) $branch->owner_id;

        $managerCanSell = $user->activeRole() === 'manager'
            && $user->id === (int) $branch->manager_id
            && (bool) $branch->manager_can_sell;

        return $ownerCanSell || $managerCanSell;
    }

    public static function canFulfill(User $user, Branch $branch): bool
    {
        return self::canOperate($user, $branch)
            && ((int) $branch->owner_id === $user->id || (bool) $branch->manager_can_sell);
    }

    public static function requireOperator(User $user, int $branchId, bool $lock = false): Branch
    {
        $branch = Branch::query()->when($lock, fn ($query) => $query->lockForUpdate())->findOrFail($branchId);

        abort_unless($user->role === 'admin' || self::canOperate($user, $branch), 404);

        return $branch;
    }

    public static function canOperate(User $user, Branch $branch): bool
    {
        if (! $branch->isActive()) {
            return false;
        }

        $owner = $branch->owner;

        return $owner?->role === 'business_owner'
            && $owner->isApproved()
            && (int) $branch->farmBusiness?->owner_user_id === (int) $branch->owner_id
            && (
                (int) $branch->owner_id === $user->id
                || (
                    (int) $branch->manager_id === $user->id
                    && ($user->invited_branch_id === null || $user->isApproved())
                    && $user->activeRole() !== 'buyer'
                )
            );
    }
}