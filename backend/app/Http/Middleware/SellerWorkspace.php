<?php

namespace App\Http\Middleware;

use App\Models\Cycle;
use App\Models\Listing;
use App\Models\LocalBuy;
use App\Models\Stock;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

class SellerWorkspace
{
    public function handle(Request $request, Closure $next): Response
    {
        $user = $request->user();
        if ($user->activeRole() === 'admin') {
            return $next($request);
        }

        abort_unless($user->actingAsSeller(), 403, 'Switch to an approved Seller account.');
        $request->attributes->set('seller_id', $user->id);

        foreach ($request->route()->parameters() as $record) {
            $cycle = match (true) {
                $record instanceof Cycle => $record,
                $record instanceof Stock => $record->cycle,
                $record instanceof Listing, $record instanceof LocalBuy => $record->stock?->cycle,
                default => is_object($record) ? $record->cycle : null,
            };
            if (is_object($record)) {
                abort_unless($cycle?->farmer_id === $user->id, 404);
            }
        }

        if ($request->has('farmer_id') && !$request->isMethod('GET')) {
            abort_unless((string) $request->input('farmer_id') === (string) $user->id, 403);
        }
        if (!$request->isMethod('GET') && $request->has('cycle_id')) {
            $cycleId = $request->validate(['cycle_id' => 'required|integer'])['cycle_id'];
            abort_unless(Cycle::whereKey($cycleId)->where('farmer_id', $user->id)->exists(), 403);
        }
        if (!$request->isMethod('GET') && $request->has('stock_id')) {
            $stockId = $request->validate(['stock_id' => 'required|integer'])['stock_id'];
            abort_unless(Stock::whereKey($stockId)
                ->whereHas('cycle', fn ($cycle) => $cycle->where('farmer_id', $user->id))->exists(), 403);
        }

        return $next($request);
    }
}
