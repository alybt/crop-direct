<?php

namespace App\Http\Controllers;

use App\Models\Payment;
use Illuminate\Http\Request;

class PaymentController extends Controller
{
    public function index() { return response()->json(Payment::all()); }
    public function store(Request $request) {
        $validated = $request->validate([
            'deal_id_local_id' => 'required|integer',
            'payment_type' => 'nullable|string|max:50',
            'amount' => 'nullable|numeric',
            'paid_in' => 'nullable|string|max:50',
            'paid_at' => 'nullable|date'
        ]);
        return response()->json(Payment::create($validated), 201);
    }
    public function show(Payment $payment) { return response()->json($payment); }
    public function update(Request $request, Payment $payment) { $payment->update($request->all()); return response()->json($payment); }
    public function destroy(Payment $payment) { $payment->delete(); return response()->json(null, 204); }
}

?>