<?php

namespace App\Http\Controllers;

use App\Models\Crop;
use App\Services\YieldReferenceAgronomySync;
use App\Support\CropCatalog;
use Illuminate\Database\QueryException;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

class CropController extends Controller
{
    public function __construct(private readonly YieldReferenceAgronomySync $yieldReferenceAgronomySync) {}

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
        $validated = $request->validate($this->rules());
        $agronomy = $validated['agronomy_profile'] ?? null;
        unset($validated['agronomy_profile']);
        $crop = Crop::create($validated);
        $this->syncAgronomyProfile($crop, $agronomy);
        $this->yieldReferenceAgronomySync->syncCrop($crop);

        return response()->json($crop->load(['category', 'variety', 'agronomyProfile']), 201);
    }

    public function show(Request $request, Crop $crop): JsonResponse
    {
        return response()->json($request->user('sanctum')?->activeRole() === 'admin' ? $crop->load('cycles') : $crop);
    }

    public function update(Request $request, Crop $crop): JsonResponse
    {
        $previousVarietyId = $crop->crop_variety_id;
        $validated = $request->validate($this->rules($crop));
        $agronomy = array_key_exists('agronomy_profile', $validated) ? $validated['agronomy_profile'] : null;
        $hasAgronomy = array_key_exists('agronomy_profile', $validated);
        unset($validated['agronomy_profile']);
        $crop->update($validated);
        if ($hasAgronomy) {
            $this->syncAgronomyProfile($crop, $agronomy);
        }
        $this->yieldReferenceAgronomySync->syncVarieties([
            $previousVarietyId === null ? null : (int) $previousVarietyId,
            $crop->crop_variety_id === null ? null : (int) $crop->crop_variety_id,
        ]);
        // Keep this crop's own profile aligned when it moved away from a
        // variety (including to no variety) so stale summaries are cleared.
        $this->yieldReferenceAgronomySync->syncCrop($crop);

        return response()->json($crop->load(['category', 'variety', 'agronomyProfile']));
    }

    public function destroy(Crop $crop): JsonResponse
    {
        try {
            $crop->delete();

            return response()->json(null, 204);
        } catch (QueryException $e) {
            return response()->json([
                'message' => 'Cannot delete crop because active farming cycles reference it.',
                'error' => $e->getMessage(),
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
            'agronomy_profile' => ['sometimes', 'nullable', 'array'],
            'agronomy_profile.days_to_maturity' => ['nullable', 'integer', 'min:0'],
            'agronomy_profile.years_to_first_bearing' => ['nullable', 'numeric', 'min:0'],
            'agronomy_profile.productive_lifespan_years' => ['nullable', 'integer', 'min:0'],
            'agronomy_profile.row_spacing_m' => ['nullable', 'numeric', 'min:0'],
            'agronomy_profile.plant_spacing_m' => ['nullable', 'numeric', 'min:0'],
            'agronomy_profile.plants_per_hectare' => ['nullable', 'integer', 'min:0'],
            'agronomy_profile.min_yield_kg_per_plant_year' => ['nullable', 'numeric', 'min:0'],
            'agronomy_profile.max_yield_kg_per_plant_year' => ['nullable', 'numeric', 'min:0'],
            'agronomy_profile.min_yield_kg_per_ha' => ['nullable', 'numeric', 'min:0'],
            'agronomy_profile.max_yield_kg_per_ha' => ['nullable', 'numeric', 'min:0'],
            'agronomy_profile.min_temp_c' => ['nullable', 'numeric'],
            'agronomy_profile.max_temp_c' => ['nullable', 'numeric'],
            'agronomy_profile.min_rainfall_mm' => ['nullable', 'integer', 'min:0'],
            'agronomy_profile.max_rainfall_mm' => ['nullable', 'integer', 'min:0'],
            'agronomy_profile.min_altitude_m' => ['nullable', 'integer'],
            'agronomy_profile.max_altitude_m' => ['nullable', 'integer'],
            'agronomy_profile.soil_ph_min' => ['nullable', 'numeric', 'min:0', 'max:14'],
            'agronomy_profile.soil_ph_max' => ['nullable', 'numeric', 'min:0', 'max:14'],
            'agronomy_profile.soil_types' => ['nullable', 'array'],
            'agronomy_profile.soil_types.*' => ['string'],
            'agronomy_profile.sunlight' => ['nullable', 'string', 'max:100'],
            'agronomy_profile.water_requirement' => ['nullable', 'string', 'max:100'],
            'agronomy_profile.planting_months' => ['nullable', 'array'],
            'agronomy_profile.planting_months.*' => ['integer', 'min:1', 'max:12'],
            'agronomy_profile.harvest_months' => ['nullable', 'array'],
            'agronomy_profile.harvest_months.*' => ['integer', 'min:1', 'max:12'],
            'agronomy_profile.propagation_methods' => ['nullable', 'array'],
            'agronomy_profile.propagation_methods.*' => ['string'],
            'agronomy_profile.notes' => ['nullable', 'string'],
        ];
    }

    /** @param array<string,mixed>|null $agronomy */
    private function syncAgronomyProfile(Crop $crop, ?array $agronomy): void
    {
        if ($agronomy === null) {
            return;
        }
        $hasAny = collect($agronomy)->filter(fn ($v) => $v !== null && $v !== '' && $v !== [])->isNotEmpty();
        if (! $hasAny) {
            $crop->agronomyProfile()->delete();

            return;
        }
        $agronomy['crop_variety_id'] = $crop->crop_variety_id;
        $agronomy['crop_id'] = $crop->id;
        $crop->agronomyProfile()->updateOrCreate(['crop_id' => $crop->id], $agronomy);
    }
}
