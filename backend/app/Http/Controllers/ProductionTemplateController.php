<?php

namespace App\Http\Controllers;

use App\Models\ProductionTemplate;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class ProductionTemplateController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        $q = ProductionTemplate::with([
            'crop:id,crop_name,local_name,scientific_name,crop_variety_id',
            'category:id,name',
            'creator:id,first_name,middle_name,last_name,email',
        ]);
        if ($request->filled('crop_id')) {
            $q->where('crop_id', (int) $request->crop_id);
        }
        if ($request->filled('crop_category_id')) {
            $q->where('crop_category_id', (int) $request->crop_category_id);
        }
        if ($request->filled('active')) {
            $q->where('is_active', $request->boolean('active'));
        }
        if ($request->filled('search')) {
            $q->where('name', 'like', '%'.$request->string('search').'%');
        }
        $q->orderByDesc('created_at');

        return $request->has('per_page') ? response()->json($q->paginate((int) $request->per_page)) : response()->json($q->get());
    }

    public function show(ProductionTemplate $productionTemplate): JsonResponse
    {
        return response()->json($productionTemplate->load(['crop', 'category', 'creator:id,first_name,middle_name,last_name,email']));
    }

    public function store(Request $request): JsonResponse
    {
        $this->authorizeStaff($request);
        $data = $this->validateData($request);
        $data['created_by'] = $request->user()->id;
        $tpl = ProductionTemplate::create($data);

        return response()->json($tpl->load(['crop', 'category']), 201);
    }

    public function update(Request $request, ProductionTemplate $productionTemplate): JsonResponse
    {
        $this->authorizeStaff($request);
        $productionTemplate->update($this->validateData($request, false));

        return response()->json($productionTemplate->fresh(['crop', 'category']));
    }

    public function destroy(Request $request, ProductionTemplate $productionTemplate): JsonResponse
    {
        $this->authorizeStaff($request);
        $productionTemplate->delete();

        return response()->json(null, 204);
    }

    private function validateData(Request $request, bool $create = true): array
    {
        $req = $create ? ['required'] : ['sometimes', 'required'];

        return $request->validate([
            'crop_id' => ['nullable', 'integer', 'exists:crops,id'],
            'crop_category_id' => ['nullable', 'integer', 'exists:crop_categories,id'],
            'name' => array_merge($req, ['string', 'max:255']),
            'description' => ['nullable', 'string'],
            'stages' => ['nullable', 'array'],
            'estimated_duration_days' => ['nullable', 'integer', 'min:0'],
            'is_active' => ['nullable', 'boolean'],
        ]);
    }

    private function authorizeStaff(Request $request): void
    {
        $user = $request->user();
        $isStaff = $user && ($user->role === 'admin' || $user->role === 'assistant' || (method_exists($user, 'hasApprovedRole') && ($user->hasApprovedRole('admin') || $user->hasApprovedRole('assistant'))));
        abort_unless($isStaff, 403, 'Staff access required.');
    }
}
