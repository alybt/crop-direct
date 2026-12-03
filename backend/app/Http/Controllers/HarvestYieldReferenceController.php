<?php

namespace App\Http\Controllers;

use App\Models\HarvestYieldReference;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class HarvestYieldReferenceController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        $q = HarvestYieldReference::with(['crop:id,crop_name', 'variety:id,name', 'validator:id,first_name,middle_name,last_name,email']);
        if ($request->filled('crop_id')) $q->where('crop_id', (int) $request->crop_id);
        if ($request->filled('crop_variety_id')) $q->where('crop_variety_id', (int) $request->crop_variety_id);
        if ($request->filled('region')) $q->where('region', 'like', '%' . $request->string('region') . '%');
        if ($request->filled('validated')) $q->where('is_validated', $request->boolean('validated'));
        if ($request->filled('search')) {
            $s = $request->string('search');
            $q->where(fn($qq) => $qq->where('crop_name', 'like', "%{$s}%")->orWhere('variety_name', 'like', "%{$s}%")->orWhere('region', 'like', "%{$s}%"));
        }
        $q->orderByDesc('created_at');
        return $request->has('per_page') ? response()->json($q->paginate((int) $request->per_page)) : response()->json($q->get());
    }

    public function show(HarvestYieldReference $harvestYieldReference): JsonResponse
    {
        return response()->json($harvestYieldReference->load(['crop', 'variety', 'validator:id,first_name,middle_name,last_name,email']));
    }

    public function store(Request $request): JsonResponse
    {
        $this->authorizeStaff($request);
        $data = $this->validateData($request);
        $item = HarvestYieldReference::create($data);
        return response()->json($item, 201);
    }

    public function update(Request $request, HarvestYieldReference $harvestYieldReference): JsonResponse
    {
        $this->authorizeStaff($request);
        $harvestYieldReference->update($this->validateData($request, false));
        return response()->json($harvestYieldReference->fresh());
    }

    public function validateReference(Request $request, HarvestYieldReference $harvestYieldReference): JsonResponse
    {
        $this->authorizeStaff($request);
        $data = $request->validate(['is_validated' => ['required', 'boolean'], 'notes' => ['nullable', 'string']]);
        $harvestYieldReference->update([
            'is_validated' => $data['is_validated'],
            'validated_by' => $data['is_validated'] ? $request->user()->id : null,
            'validated_at' => $data['is_validated'] ? now() : null,
            'notes' => $data['notes'] ?? $harvestYieldReference->notes,
        ]);
        return response()->json($harvestYieldReference->fresh(['validator:id,first_name,middle_name,last_name,email']));
    }

    public function destroy(Request $request, HarvestYieldReference $harvestYieldReference): JsonResponse
    {
        $this->authorizeStaff($request);
        $harvestYieldReference->delete();
        return response()->json(null, 204);
    }

    private function validateData(Request $request, bool $create = true): array
    {
        $req = $create ? ['required'] : ['sometimes', 'required'];
        return $request->validate([
            'crop_id' => ['nullable', 'integer', 'exists:crops,id'],
            'crop_variety_id' => ['nullable', 'integer', 'exists:crop_varieties,id'],
            'crop_name' => array_merge($req, ['string', 'max:255']),
            'variety_name' => ['nullable', 'string', 'max:255'],
            'region' => ['nullable', 'string', 'max:255'],
            'season' => ['nullable', 'string', 'max:100'],
            'min_yield' => ['nullable', 'numeric', 'min:0'],
            'max_yield' => ['nullable', 'numeric', 'min:0'],
            'avg_yield' => ['nullable', 'numeric', 'min:0'],
            'yield_unit' => ['nullable', 'string', 'max:50'],
            'source' => ['nullable', 'string', 'max:255'],
            'is_validated' => ['nullable', 'boolean'],
            'notes' => ['nullable', 'string'],
        ]);
    }

    private function authorizeStaff(Request $request): void
    {
        $user = $request->user();
        $isStaff = $user && ($user->role === 'admin' || $user->role === 'assistant' || (method_exists($user, 'hasApprovedRole') && ($user->hasApprovedRole('admin') || $user->hasApprovedRole('assistant'))));
        abort_unless($isStaff, 403, 'Staff access required.');
    }
}
