<?php

namespace App\Http\Controllers;

use App\Models\Payment;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class PaymentController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        $query = Payment::query();
        $user = $request->user();
        if ($user->activeRole() !== 'admin') {
            $query->where(function ($payments) use ($user) {
                $payments->whereHas('deal.offer', fn ($offer) => $offer->forParticipant($user));
                if ($user->actingAsSeller()) {
                    $payments->orWhere(fn ($local) => $local->whereDoesntHave('deal')
                        ->whereHas('localBuy.stock.cycle', fn ($cycle) => $cycle->where('farmer_id', $user->id)));
                }
            });
        }

        if ($request->filled('deal_id_local_id')) {
            $query->where('deal_id_local_id', $request->deal_id_local_id);
        }

        if ($request->filled('payment_type')) {
            $query->where('payment_type', $request->payment_type);
        }

        if ($request->filled('paid_in')) {
            $query->where('paid_in', $request->paid_in);
        }

        if ($request->has('per_page')) {
            return response()->json($query->paginate((int) $request->per_page));
        }

        return response()->json($query->get());
    }

    public function store(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'deal_id_local_id' => 'required|integer',
            'payment_type' => 'nullable|string|max:50',
            'amount' => 'required|numeric|min:0',
            'paid_in' => 'nullable|string|max:50',
            'paid_at' => 'nullable|date',
        ]);

        if (empty($validated['paid_at'])) {
            $validated['paid_at'] = now();
        }

        $payment = Payment::create($validated);

        return response()->json($payment, 201);
    }

    public function show(Payment $payment): JsonResponse
    {
        $payment->load('deal');
        if (!$payment->deal) {
            $payment->load('localBuy');
        }

        return response()->json($payment);
    }

    public function update(Request $request, Payment $payment): JsonResponse
    {
        $validated = $request->validate([
            'deal_id_local_id' => 'sometimes|required|integer',
            'payment_type' => 'nullable|string|max:50',
            'amount' => 'sometimes|required|numeric|min:0',
            'paid_in' => 'nullable|string|max:50',
            'paid_at' => 'nullable|date',
        ]);

        $payment->update($validated);

        return response()->json($payment);
    }

    public function destroy(Payment $payment): JsonResponse
    {
        $payment->delete();

        return response()->json(null, 204);
    }
}
