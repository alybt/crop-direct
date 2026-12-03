<?php

namespace App\Http\Controllers;

use App\Models\SellerApplication;
use App\Models\User;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Symfony\Component\HttpFoundation\StreamedResponse;

class SellerApplicationController extends Controller
{
    public function index(): JsonResponse
    {
        return response()->json(SellerApplication::with('user:id,first_name,middle_name,last_name,email')
            ->whereHas('user')->latest('updated_at')->get()
            ->each(fn (SellerApplication $application) => $application->setAttribute('has_document', $application->document_path !== null)));
    }

    public function store(Request $request): JsonResponse
    {
        $applicant = $request->user();
        abort_unless(in_array($applicant->role, ['buyer', 'manager'], true)
            || ($applicant->role === 'business_owner' && $applicant->verification === 'verified'), 403);
        DB::transaction(function () use ($request) {
            $user = User::lockForUpdate()->findOrFail($request->user()->id);
            abort_if(in_array($user->sellerApplication?->status, ['pending', 'approved'], true), 409);
            $user->sellerApplication()->updateOrCreate([], ['status' => 'pending', 'reason' => null]);
        });

        return response()->json($request->user()->fresh()->accountDetails(), 201);
    }

    public function review(Request $request, User $user): JsonResponse
    {
        $validated = $request->validate([
            'status' => 'required|in:approved,rejected,revoked',
            'reason' => 'required_unless:status,approved|nullable|string|max:1000',
        ]);

        DB::transaction(function () use ($user, $validated) {
            $user = User::lockForUpdate()->findOrFail($user->id);
            abort_if($user->role === 'admin', 403);
            $application = $user->sellerApplication ?? abort(404);
            $expected = $validated['status'] === 'revoked' ? 'approved' : 'pending';
            abort_unless($application->status === $expected, 409, 'This application has already changed.');
            if ($validated['status'] === 'approved' && $user->role !== 'business_owner') {
                DB::table('user_role_grants')->insertOrIgnore([
                    'user_id' => $user->id,
                    'role' => $user->role === 'manager' ? 'buyer' : 'manager',
                ]);
            } elseif ($validated['status'] !== 'approved') {
                DB::table('user_role_grants')->where(['user_id' => $user->id, 'role' => 'manager'])->delete();
                $user->forceFill(['active_role' => null])->save();
            }
            $application->update([
                'status' => $validated['status'],
                'reason' => $validated['status'] === 'approved' ? null : $validated['reason'],
            ]);
        });

        return response()->json($user->fresh()->accountDetails());
    }

    public function document(User $user): StreamedResponse
    {
        $path = $user->sellerApplication?->document_path;
        $disk = Storage::disk('local');
        abort_unless($path && $disk->exists($path), 404);

        return $disk->download($path, 'seller-verification.'.pathinfo($path, PATHINFO_EXTENSION), [
            'Cache-Control' => 'private, no-store',
        ]);
    }
}
