<?php

namespace App\Http\Controllers;

use App\Models\Payment;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Facades\DB;

class PaymentController extends Controller
{
    /** Photos and PDF receipts, up to 5 MB. */
    private const PROOF_RULE = 'file|mimes:jpg,jpeg,png,webp,pdf|max:5120';

    public function index(Request $request): JsonResponse
    {
        $query = Payment::query();
        $query->whereHas('deal.offer', fn ($offer) => $offer->forParticipant($request->user()));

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
            'deal_id_local_id' => 'required|exists:deals,id',
            'payment_type' => 'nullable|string|max:50',
            'amount' => 'required|numeric|min:0',
            'paid_in' => 'nullable|string|max:50',
            'paid_at' => 'nullable|date',
            'proof' => 'nullable|'.self::PROOF_RULE,
        ]);

        if (empty($validated['paid_at'])) {
            $validated['paid_at'] = now();
        }

        unset($validated['proof']);
        $actor = $request->user();
        $validated['payment_status'] = $actor->activeRole() === 'buyer' ? 'pending_confirmation' : 'recorded';
        abort_if($actor->activeRole() === 'buyer' && strtolower((string) ($validated['payment_type'] ?? '')) === 'interest', 403);
        $payment = Payment::create($validated);
        $this->storeProof($payment, $request);

        return response()->json($payment->fresh(), 201);
    }

    public function confirmReceipt(Request $request, Payment $payment): JsonResponse
    {
        abort_if($request->user()->activeRole() === 'buyer', 403);
        $payment = DB::transaction(function () use ($payment) {
            $payment = Payment::query()->lockForUpdate()->findOrFail($payment->id);
            abort_unless($payment->payment_status === 'pending_confirmation', 409);
            $payment->update(['payment_status' => 'recorded']);

            return $payment;
        }, 3);

        return response()->json($payment);
    }

    public function show(Payment $payment): JsonResponse
    {
        return response()->json($payment->load('deal'));
    }

    public function update(Request $request, Payment $payment): JsonResponse
    {
        abort_if($request->user()->activeRole() === 'buyer', 403);
        $this->ensureManualPayment($payment);

        $validated = $request->validate([
            'deal_id_local_id' => 'sometimes|required|exists:deals,id',
            'payment_type' => 'nullable|string|max:50',
            'amount' => 'sometimes|required|numeric|min:0',
            'paid_in' => 'nullable|string|max:50',
            'paid_at' => 'nullable|date',
            'proof' => 'nullable|'.self::PROOF_RULE,
        ]);

        unset($validated['proof']);
        $payment->update($validated);
        $this->storeProof($payment, $request);

        return response()->json($payment->fresh());
    }

    /**
     * Attach (or replace) a receipt for a payment that was already recorded.
     */
    public function uploadProof(Request $request, Payment $payment): JsonResponse
    {
        $request->validate(['proof' => 'required|'.self::PROOF_RULE]);

        $this->storeProof($payment, $request);

        return response()->json($payment->fresh());
    }

    public function removeProof(Payment $payment): JsonResponse
    {
        $this->deleteProofFile($payment);

        $payment->update([
            'proof_path' => null,
            'proof_name' => null,
            'proof_mime' => null,
            'proof_uploaded_at' => null,
        ]);

        return response()->json($payment->fresh());
    }

    public function destroy(Request $request, Payment $payment): JsonResponse
    {
        abort_if($request->user()->activeRole() === 'buyer', 403);
        $this->ensureManualPayment($payment);

        $this->deleteProofFile($payment);
        $payment->delete();

        return response()->json(null, 204);
    }

    private function storeProof(Payment $payment, Request $request): void
    {
        if (! $request->hasFile('proof')) {
            return;
        }

        $file = $request->file('proof');
        $path = $file->store('payment-proofs/'.$payment->deal_id_local_id, 'public');

        $this->deleteProofFile($payment);

        $payment->update([
            'proof_path' => $path,
            'proof_name' => $file->getClientOriginalName(),
            'proof_mime' => $file->getMimeType(),
            'proof_uploaded_at' => now(),
        ]);
    }

    private function deleteProofFile(Payment $payment): void
    {
        if (! $payment->proof_path) {
            return;
        }

        $disk = Storage::disk('public');
        if ($disk->exists($payment->proof_path)) {
            $disk->delete($payment->proof_path);
        }
    }

    private function ensureManualPayment(Payment $payment): void
    {
        if ($payment->payrex_checkout_id || $payment->payrex_payment_intent_id || $payment->payrex_payment_id) {
            abort(409, 'PayRex payment records cannot be edited or deleted. Record a separate correction instead.');
        }
    }
}
