<?php

namespace App\Http\Middleware;

use App\Models\Deal;
use App\Models\LocalBuy;
use App\Models\Payment;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

class TransactionAccess
{
    public function handle(Request $request, Closure $next): Response
    {
        $user = $request->user();
        if ($user->activeRole() === 'admin') {
            return $next($request);
        }

        $record = collect($request->route()->parameters())->first();
        $payment = $record instanceof Payment || str_starts_with($request->route()->getName(), 'payments.');
        $key = $payment ? 'deal_id_local_id' : 'deal_id';
        $readOnly = $request->isMethodSafe();
        $ids = array_filter([$record?->{$key}]);
        if (!$readOnly && $request->has($key)) {
            $ids[] = $request->validate([$key => 'required|integer|min:1'])[$key];
        }
        foreach (array_unique($ids) as $id) {
            $deal = Deal::find($id);
            $authorized = $deal
                ? ($readOnly ? $deal->offer()->forParticipant($user) : $deal->offer()->visibleTo($user))->exists()
                : $payment && $user->actingAsSeller() && LocalBuy::whereKey($id)
                    ->whereHas('stock.cycle', fn ($cycle) => $cycle->where('farmer_id', $user->id))->exists();
            abort_unless($authorized, 404);
        }

        return $next($request);
    }
}
