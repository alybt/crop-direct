<?php

namespace App\Http\Controllers;

use App\Models\Cycle;
use App\Models\Listing;
use App\Support\BranchAccess;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;

class HarvestListingController extends Controller
{
    public function forecast(Request $request): JsonResponse
    {
        $data = $request->validate([
            'cycle_id' => 'required|integer',
            'expected_harvest_on' => 'required|date_format:Y-m-d|after_or_equal:today',
            'quantity_kg' => 'required|numeric|decimal:0,2|min:0.01|max:99999999.99',
        ]);

        $listing = DB::transaction(function () use ($request, $data) {
            $cycle = Cycle::query()->lockForUpdate()->findOrFail($data['cycle_id']);
            abort_unless($cycle->branch_id, 403, 'Choose a branch production cycle.');
            BranchAccess::requireSeller($request->user(), (int) $cycle->branch_id, lock: true);
            abort_if($cycle->stocks()->exists() || in_array($cycle->status, ['harvested', 'completed', 'archived'], true),
                409, 'Publish a harvested stock lot for this cycle.');
            abort_if(Listing::query()->where('forecast_cycle_id', $cycle->id)->where('status', 'available')->exists(),
                409, 'This cycle already has an open harvest forecast.');

            return Listing::create([
                'forecast_cycle_id' => $cycle->id, 'expected_harvest_on' => $data['expected_harvest_on'],
                'quantity_kg' => $data['quantity_kg'], 'status' => 'available',
            ]);
        }, 3);

        return response()->json($listing, 201);
    }

    public function interest(Request $request, Listing $listing): JsonResponse
    {
        $buyer = $request->user();
        abort_unless($buyer->activeRole() === 'buyer' && $buyer->verification === 'verified', 403);

        DB::transaction(function () use ($buyer, $listing) {
            $listing = Listing::query()->lockForUpdate()->findOrFail($listing->id);
            abort_unless($listing->forecast_cycle_id && $listing->status === 'available', 409,
                'Only open harvest forecasts can receive interest.');
            $branch = $listing->branch();
            abort_unless($branch, 409);
            abort_if(in_array($buyer->id, [(int) $branch->owner_id, (int) $branch->manager_id], true), 403);

            DB::table('listing_interests')->insertOrIgnore([
                'listing_id' => $listing->id, 'buyer_id' => $buyer->id,
                'created_at' => now(), 'updated_at' => now(),
            ]);
        }, 3);

        return response()->json(['interested' => true]);
    }

    public function closeForecast(Request $request, Listing $listing): JsonResponse
    {
        DB::transaction(function () use ($request, $listing) {
            $listing = Listing::query()->lockForUpdate()->findOrFail($listing->id);
            abort_unless($listing->forecast_cycle_id, 404);
            $branch = $listing->branch();
            abort_unless($branch, 404);
            BranchAccess::requireSeller($request->user(), $branch->id, lock: true);
            $listing->update(['status' => 'cancelled']);
        }, 3);

        return response()->json(null, 204);
    }

    public function uploadPhoto(Request $request, Listing $listing): JsonResponse
    {
        abort_unless($listing->stock_id && $listing->visibleToSeller($request->user()), 404);
        $request->validate(['photo' => 'required|image|mimes:jpg,jpeg,png,webp|max:4096']);

        $disk = Storage::disk('local');
        $path = $request->file('photo')->store('listing-photos', 'local');
        abort_unless($path, 500, 'The photo could not be stored.');

        try {
            $previous = DB::transaction(function () use ($request, $listing, $path) {
                $listing = Listing::query()->lockForUpdate()->findOrFail($listing->id);
                abort_unless($listing->stock_id && $listing->visibleToSeller($request->user()), 404);
                $previous = $listing->crop_photo_path;
                $listing->update(['crop_photo_path' => $path]);

                return $previous;
            }, 3);
        } catch (\Throwable $failure) {
            $disk->delete($path);
            throw $failure;
        }
        if ($previous) {
            $disk->delete($previous);
        }

        return response()->json(['has_crop_photo' => true]);
    }

    public function photo(Listing $listing)
    {
        $path = $listing->crop_photo_path;
        $disk = Storage::disk('local');
        abort_unless($path && $disk->exists($path), 404);

        return $disk->response($path, headers: ['X-Content-Type-Options' => 'nosniff']);
    }
}
