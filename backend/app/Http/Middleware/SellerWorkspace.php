<?php

namespace App\Http\Middleware;

use App\Models\Cycle;
use App\Models\Expense;
use App\Models\ExpenseItem;
use App\Models\Listing;
use App\Models\LocalBuy;
use App\Models\Stock;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

class SellerWorkspace
{
    /** Routes blocked for Pending Farmers (farm & cost setup stays open; selling stays locked). */
    private const SELLING_ROUTE_PREFIXES = [
        'listings.',
        'local-buys.',
    ];

    public function handle(Request $request, Closure $next): Response
    {
        $user = $request->user();
        $role = $user->activeRole();

        if ($role === 'admin') {
            return $next($request);
        }

        // Managers cannot enter the branch workspace until approved by the owner.
        if ($role === 'manager' && ! $user->isApproved()) {
            abort(403, 'Your manager account is pending approval from your business owner.');
        }

        // Business Owners: branches & selling unlock after approval.
        if ($role === 'business_owner') {
            abort_unless(
                $user->isApproved(),
                403,
                'Your business owner account is pending approval. Branches and selling stay locked until approved.',
            );

            $managerIds = $user->ownedBranches()->whereNotNull('manager_id')->pluck('manager_id')->all();
            $visibleFarmerIds = array_values(array_unique([$user->id, ...$managerIds]));

            if ($request->isMethodSafe()
                && in_array($request->route()?->getName(), ['cycles.index', 'cycles.show'], true)) {
                $cycle = $request->route('cycle');
                abort_if($cycle instanceof Cycle && ! in_array($cycle->farmer_id, $visibleFarmerIds, true), 404);
                $request->attributes->set('branch_manager_ids', $visibleFarmerIds);
                $request->attributes->set('seller_id', $user->id);

                return $next($request);
            }
        }

        // Solo Farmer / Seller: can set up farm & costs while Pending, cannot list or sell until Approved.
        if ($role === 'farmer' && $user->isPending()) {
            $routeName = (string) ($request->route()?->getName() ?? '');
            foreach (self::SELLING_ROUTE_PREFIXES as $prefix) {
                if (str_starts_with($routeName, $prefix)) {
                    abort(
                        403,
                        'Your account is pending approval. You can set up your farm and costs now, but listing and selling unlock after approval.',
                    );
                }
            }
        } else {
            abort_unless($user->actingAsSeller(), 403, 'An approved seller account is required.');
        }

        $request->attributes->set('seller_id', $user->id);

        foreach ($request->route()->parameters() as $record) {
            $cycle = match (true) {
                $record instanceof Cycle => $record,
                $record instanceof Stock => $record->cycle,
                $record instanceof Listing, $record instanceof LocalBuy => $record->stock?->cycle,
                $record instanceof ExpenseItem => $record->expense?->cycle,
                default => is_object($record) ? ($record->cycle ?? null) : null,
            };

            if (is_object($record)) {
                abort_unless($cycle?->farmer_id === $user->id, 404);
            }
        }

        if ($request->has('farmer_id') && ! $request->isMethod('GET')) {
            abort_unless((string) $request->input('farmer_id') === (string) $user->id, 403);
        }

        if (! $request->isMethod('GET') && $request->has('cycle_id')) {
            $cycleId = $request->validate(['cycle_id' => 'required|integer'])['cycle_id'];
            abort_unless(Cycle::whereKey($cycleId)->where('farmer_id', $user->id)->exists(), 403);
        }

        if (! $request->isMethod('GET') && $request->has('stock_id')) {
            $stockId = $request->validate(['stock_id' => 'required|integer'])['stock_id'];
            abort_unless(Stock::whereKey($stockId)
                ->whereHas('cycle', fn ($cycle) => $cycle->where('farmer_id', $user->id))->exists(), 403);
        }

        if (! $request->isMethod('GET') && $request->has('expense_id')) {
            $expenseId = $request->validate(['expense_id' => 'required|integer'])['expense_id'];
            abort_unless(Expense::whereKey($expenseId)
                ->whereHas('cycle', fn ($cycle) => $cycle->where('farmer_id', $user->id))->exists(), 403);
        }

        return $next($request);
    }
}
