<?php

namespace App\Http\Controllers;

use App\Models\Crop;
use App\Support\CropCatalog;
use Illuminate\Database\QueryException;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

class CropController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        $query = Crop::query();

        if ($request->filled('search')) {
            $search = $request->input('search');
            $query->where(function ($query) use ($search) {
                $query->where('crop_name', 'like', "%{$search}%")
                    ->orWhere('scientific_name', 'like', "%{$search}%")
                    ->orWhere('local_name', 'like', "%{$search}%")
                    ->orWhereHas('variety', fn ($q) => $q->where('name', 'like', "%{$search}%")->orWhere('type', 'like', "%{$search}%"));
            });
        }

        if ($request->filled('crop_category_id')) {
            $query->where('crop_category_id', $request->integer('crop_category_id'));
        }

        if ($request->filled('crop_type')) {
            $query->where('crop_type', $request->input('crop_type'));
        }

        if ($request->filled('harvest_model')) {
            $query->where('harvest_model', $request->input('harvest_model'));
        }

        if ($request->boolean('with_cycles') && $request->user('sanctum')?->activeRole() === 'admin') {
            $query->with('cycles');
        }

        if ($request->has('per_page')) {
            return response()->json($query->paginate((int) $request->per_page));
        }

        return response()->json($query->get());
    }

    public function store(Request $request): JsonResponse
    {
        $crop = Crop::create($request->validate($this->rules()));

        return response()->json($crop, 201);
    }

    public function show(Request $request, Crop $crop): JsonResponse
    {
        return response()->json($request->user('sanctum')?->activeRole() === 'admin' ? $crop->load('cycles') : $crop);
    }

    public function update(Request $request, Crop $crop): JsonResponse
    {
        $crop->update($request->validate($this->rules($crop)));

        return response()->json($crop);
    }

    public function destroy(Crop $crop): JsonResponse
    {
        try {
            $crop->delete();
            return response()->json(null, 204);
        } catch (QueryException $e) {
            return response()->json([
                'message' => 'Cannot delete crop because active farming cycles reference it.',
                'error' => $e->getMessage()
            ], 409);
        }
    }

    /** @return array<string, mixed> */
    private function rules(?Crop $crop = null): array
    {
        $nameRule = Rule::unique('crops', 'crop_name');
        if ($crop !== null) {
            $nameRule->ignore($crop->id);
        }

        $nameRules = $crop === null ? ['nullable'] : ['sometimes', 'nullable'];

        return [
            'crop_name' => array_merge($nameRules, ['string', 'max:100', $nameRule]),
            'crop_category_id' => ['nullable', 'integer', 'exists:crop_categories,id'],
            'crop_variety_id' => ['nullable', 'integer', 'exists:crop_varieties,id'],
            'calculation_model_id' => ['nullable', 'integer', 'exists:yield_calculation_models,id'],
            'scientific_name' => ['nullable', 'string', 'max:150'],
            'local_name' => ['nullable', 'string', 'max:150'],
            'family' => ['nullable', 'string', 'max:150'],
            'growth_habit' => ['nullable', 'string', 'max:100'],
            'life_cycle' => ['nullable', 'string', 'max:100'],
            'description' => ['nullable', 'string'],
            'image_path' => ['nullable', 'string', 'max:255'],
            'is_active' => ['sometimes', 'boolean'],
            'crop_type' => ['sometimes', 'required', Rule::in(CropCatalog::CROP_TYPES)],
            'harvest_model' => ['sometimes', 'required', Rule::in(CropCatalog::HARVEST_MODELS)],
        ];
    }
}
