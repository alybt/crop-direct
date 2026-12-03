<?php

namespace App\Http\Controllers;

use App\Models\CropMarketPrice;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class CropMarketPriceController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        $q = CropMarketPrice::query()->with(['crop:id,crop_category_id,crop_variety_id', 'variety:id,name,type']);
        if ($request->filled('search')) {
            $s = $request->input('search');
            $q->where(function ($qq) use ($s) {
                $qq->where('crop_name', 'like', "%{$s}%")
                    ->orWhere('variety_name', 'like', "%{$s}%")
                    ->orWhere('region', 'like', "%{$s}%")
                    ->orWhere('market', 'like', "%{$s}%");
            });
        }
        if ($request->filled('crop_id')) $q->where('crop_id', $request->integer('crop_id'));
        if ($request->filled('crop_variety_id')) $q->where('crop_variety_id', $request->integer('crop_variety_id'));
        if ($request->filled('region')) $q->where('region', 'like', '%' . $request->input('region') . '%');
        $q->orderByDesc('price_date')->orderByDesc('id');

        if ($request->has('per_page')) return response()->json($q->paginate((int) $request->per_page));
        return response()->json($q->get());
    }

    public function show(CropMarketPrice $cropMarketPrice): JsonResponse
    {
        return response()->json($cropMarketPrice->load(['crop', 'variety']));
    }

    public function store(Request $request): JsonResponse
    {
        $this->authorizeStaff($request);
        $data = $request->validate($this->rules());
        $price = CropMarketPrice::create($data);
        return response()->json($price, 201);
    }

    public function update(Request $request, CropMarketPrice $cropMarketPrice): JsonResponse
    {
        $this->authorizeStaff($request);
        $cropMarketPrice->update($request->validate($this->rules(false)));
        return response()->json($cropMarketPrice);
    }

    public function destroy(Request $request, CropMarketPrice $cropMarketPrice): JsonResponse
    {
        $this->authorizeStaff($request);
        $cropMarketPrice->delete();
        return response()->json(null, 204);
    }

    private function rules(bool $create = true): array
    {
        $req = $create ? ['required'] : ['sometimes', 'required'];
        return [
            'crop_id' => ['nullable', 'integer', 'exists:crops,id'],
            'crop_variety_id' => ['nullable', 'integer', 'exists:crop_varieties,id'],
            'crop_name' => array_merge($req, ['string', 'max:255']),
            'variety_name' => ['nullable', 'string', 'max:255'],
            'region' => ['nullable', 'string', 'max:255'],
            'market' => ['nullable', 'string', 'max:255'],
            'unit' => ['nullable', 'string', 'max:50'],
            'min_price' => ['nullable', 'numeric', 'min:0'],
            'max_price' => ['nullable', 'numeric', 'min:0'],
            'avg_price' => ['nullable', 'numeric', 'min:0'],
            'currency' => ['nullable', 'string', 'max:10'],
            'source' => ['nullable', 'string', 'max:255'],
            'price_date' => ['nullable', 'date'],
        ];
    }

    private function authorizeStaff(Request $request): void
    {
        $user = $request->user();
        $isStaff = $user && ($user->role === 'admin' || $user->role === 'assistant' || $user->hasApprovedRole('admin') || $user->hasApprovedRole('assistant'));
        abort_unless($isStaff, 403, 'Staff access required.');
    }
}
