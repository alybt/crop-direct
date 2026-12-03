<?php

namespace App\Http\Middleware;

use App\Models\Cycle;
use App\Models\Expense;
use App\Models\ExpenseItem;
use App\Models\Listing;
use App\Models\LocalBuy;
use App\Models\Stock;
use App\Models\Worker;
use Illuminate\Support\Facades\DB;
use App\Support\BranchAccess;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

class SellerWorkspace
{
    public function handle(Request $request, Closure $next): Response
    {
        $user = $request->user();
        $route = $request->route();
        $cycles = [];
        foreach ($route->parameters() as $record) {
            if ($cycle = $this->cycleFor($record)) {
                $cycles[] = $cycle;
            }
        }
        foreach (['cycle_id' => Cycle::class, 'stock_id' => Stock::class, 'expense_id' => Expense::class] as $key => $model) {
            if ($request->filled($key)) {
                $id = $request->validate([$key => 'required|integer|min:1'])[$key];
                $record = $model::query()->findOrFail($id);
                if ($cycle = $this->cycleFor($record)) {
                    $cycles[] = $cycle;
                }
            }
        }

        // Also check components array for stock_ids (listing creation)
        $components = $request->input('components', []);
        if (is_array($components)) {
            foreach ($components as $component) {
                if (isset($component['stock_id'])) {
                    $record = Stock::query()->findOrFail((int) $component['stock_id']);
                    if ($cycle = $this->cycleFor($record)) {
                        $cycles[] = $cycle;
                    }
                }
            }
        }

        $workerIds = collect($request->input('items', []))
            ->pluck('worker_id')->push($request->input('worker_id'))->filter()->unique();
        $branchId = $request->filled('branch_id')
            ? $request->validate(['branch_id' => 'required|integer|min:1'])['branch_id']
            : collect($cycles)->pluck('branch_id')->filter()->first();
        if ($branchId) {
            $branch = BranchAccess::requireOperator($user, (int) $branchId);
            foreach ($cycles as $cycle) {
                abort_unless((int) $cycle->branch_id === (int) $branchId, 404);
            }

            if ($worker = $route->parameter('worker')) {
                $workerIds->push($worker->id);
            }
            foreach ($workerIds as $workerId) {
                abort_unless(is_numeric($workerId) && DB::table('branch_workers')
                    ->join('workers', 'workers.id', '=', 'branch_workers.worker_id')
                    ->where('branch_workers.branch_id', $branchId)->where('branch_workers.worker_id', $workerId)
                    ->where('workers.business_id', $branch->farm_business_id)->exists(), 404);
            }
            $request->attributes->set('authorized_branch_id', (int) $branchId);
            $request->attributes->set('authorized_business_id', (int) $branch->farm_business_id);

            return $next($request);
        }

        // Handle Business Owner for branch-owned stock (e.g., listing creation)
        if ($user->activeRole() === 'business_owner' && $user->verification === 'verified') {
            $ownedBranchIds = $user->ownedBranches()->whereHas('farmBusiness', fn ($b) => $b->where('owner_user_id', $user->id))->pluck('id')->all();
            if (!empty($ownedBranchIds)) {
                // Check if all cycles belong to owned branches
                $unauthorizedCycles = collect($cycles)->filter(fn ($cycle) => !in_array((int) $cycle->branch_id, $ownedBranchIds));
                abort_unless($unauthorizedCycles->isEmpty(), 403, 'Stock does not belong to your authorized branch.');

                // Use the first branch_id as authorized_branch_id
                $branchId = collect($cycles)->pluck('branch_id')->filter()->first();
                if ($branchId) {
                    $branch = Branch::findOrFail((int) $branchId);
                    $request->attributes->set('authorized_branch_id', (int) $branchId);
                    $request->attributes->set('authorized_business_id', (int) $branch->farm_business_id);
                    return $next($request);
                }
            }
        }

        if ($user->activeRole() === 'admin') {
            abort_if(str_starts_with((string) $route->getName(), 'workers.'), 403);
            return $next($request);
        }
        if ($user->activeRole() === 'business_owner' && $route->getName() === 'cycles.index') {
            $branchIds = $user->verification === 'verified'
                ? $user->ownedBranches()->whereHas('farmBusiness', fn ($business) => $business->where('owner_user_id', $user->id))->pluck('id')->all()
                : [];
            $request->attributes->set('branch_ids', $branchIds);

            return $next($request);
        }

        abort_unless($user->actingAsSeller(), 403, 'Switch to an approved Seller account.');
        $request->attributes->set('seller_id', $user->id);

        if ($route->parameter('worker')?->business_id !== null
            || Worker::query()->whereIn('id', $workerIds)->whereNotNull('business_id')->exists()) {
            abort(404);
        }

        foreach ($request->route()->parameters() as $record) {
            $cycle = $this->cycleFor($record);
            if (is_object($record) && ! $record instanceof Worker) {
                abort_unless($cycle?->farmer_id === $user->id && $cycle->branch_id === null, 404);
            }
        }

        if ($request->has('farmer_id') && !$request->isMethod('GET')) {
            abort_unless((string) $request->input('farmer_id') === (string) $user->id, 403);
        }
        if (!$request->isMethod('GET') && $request->has('cycle_id')) {
            $cycleId = $request->validate(['cycle_id' => 'required|integer'])['cycle_id'];
            abort_unless(Cycle::whereKey($cycleId)->whereNull('branch_id')->where('farmer_id', $user->id)->exists(), 403);
        }
        if (!$request->isMethod('GET') && $request->has('stock_id')) {
            $stockId = $request->validate(['stock_id' => 'required|integer'])['stock_id'];
            abort_unless(Stock::whereKey($stockId)
                ->whereHas('cycle', fn ($cycle) => $cycle->whereNull('branch_id')->where('farmer_id', $user->id))->exists(), 403);
        }
        if (!$request->isMethod('GET') && $request->has('expense_id')) {
            $expenseId = $request->validate(['expense_id' => 'required|integer'])['expense_id'];
            abort_unless(Expense::whereKey($expenseId)->whereHas('cycle', fn ($cycle) => $cycle->whereNull('branch_id')->where('farmer_id', $user->id))->exists(), 403);
        }

        return $next($request);
    }
    private function cycleFor(mixed $record): ?Cycle
    {
        return match (true) {
            $record instanceof Cycle => $record,
            $record instanceof Listing, $record instanceof LocalBuy => $record->stock?->cycle,
            $record instanceof ExpenseItem => $record->expense?->cycle,
            is_object($record) && method_exists($record, 'cycle') => $record->cycle,
            default => null,
        };
    }
}
