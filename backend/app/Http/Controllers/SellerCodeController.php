<?php

namespace App\Http\Controllers;

use App\Models\SellerCode;
use App\Models\User;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

class SellerCodeController extends Controller
{
    public function issue(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'recipient_email' => 'required|email|max:254',
        ]);

        return DB::transaction(function () use ($request, $validated) {
            $manager = User::query()->lockForUpdate()->findOrFail($request->user()->id);
            abort_unless($manager->actingAsSeller(), 403, 'An approved seller account is required to issue codes.');

            $recipient = User::query()
                ->whereRaw('LOWER(email) = ?', [strtolower(trim($validated['recipient_email']))])
                ->first();
            abort_unless($recipient, 404, 'No buyer account was found with that email.');
            abort_if((int) $recipient->id === (int) $manager->id, 422, 'You cannot issue a code to yourself.');
            abort_unless(
                $recipient->activeRole() === 'buyer'
                    && in_array('buyer', $recipient->assignedRoles(), true),
                422,
                'Seller codes can only be issued to buyer accounts.',
            );
            abort_if(
                $recipient->sellerApproved()
                    && in_array('manager', $recipient->assignedRoles(), true),
                409,
                'This buyer already has seller access.',
            );

            $code = Str::upper(Str::random(16));
            $sellerCode = SellerCode::create([
                'issuer_id' => $manager->id,
                'recipient_user_id' => $recipient->id,
                'code_hash' => hash('sha256', $code),
                'expires_at' => now()->addDays(7),
            ]);

            return response()->json([
                'code' => $code,
                'recipient_email' => $recipient->email,
                'expires_at' => $sellerCode->expires_at->toIso8601String(),
            ], 201);
        });
    }

    public function redeem(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'code' => 'required|string|max:32',
        ]);
        $normalizedCode = strtoupper((string) preg_replace('/[\s-]+/', '', trim($validated['code'])));
        $codeHash = hash('sha256', $normalizedCode);

        return DB::transaction(function () use ($request, $codeHash) {
            $sellerCode = SellerCode::query()
                ->where('code_hash', $codeHash)
                ->lockForUpdate()
                ->first();
            abort_unless($sellerCode, 422, 'The seller code is invalid.');
            abort_if($sellerCode->redeemed_at, 409, 'The seller code has already been used.');
            abort_if($sellerCode->expires_at->isPast(), 422, 'The seller code has expired.');

            $buyer = User::query()->lockForUpdate()->findOrFail($request->user()->id);
            abort_unless(
                $buyer->activeRole() === 'buyer'
                    && in_array('buyer', $buyer->assignedRoles(), true),
                403,
                'Only a buyer can redeem a seller code.',
            );
            abort_unless((int) $sellerCode->recipient_user_id === (int) $buyer->id, 403, 'This seller code was issued to another buyer.');

            $issuer = User::query()->findOrFail($sellerCode->issuer_id);
            abort_unless(
                $issuer->sellerApproved() && in_array('manager', $issuer->assignedRoles(), true),
                409,
                'The issuing manager is no longer authorized to activate seller accounts.',
            );

            $sellerCode->forceFill(['redeemed_at' => now()])->save();
            $buyer->sellerApplication()->updateOrCreate([], [
                'status' => 'approved',
                'reason' => null,
            ]);
            DB::table('user_role_grants')->insertOrIgnore([
                'user_id' => $buyer->id,
                'role' => 'manager',
            ]);
            $buyer->forceFill(['active_role' => 'buyer'])->save();

            return response()->json($buyer->fresh()->accountDetails());
        });
    }
}
