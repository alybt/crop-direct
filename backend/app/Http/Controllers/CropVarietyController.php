<?php

namespace App\Http\Controllers;

use App\Models\CropVariety;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

class CropVarietyController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        $query = CropVariety::query()->withCount('crops');

        if ($request->filled('search')) {
            $search = $request->input('search');
            $query->where(function ($q) use ($search) {
                $q->where('name', 'like', "%{$search}%")
                    ->orWhere('code', 'like', "%{$search}%")
                    ->orWhere('type', 'like', "%{$search}%");
            });
        }
        if ($request->filled('type')) {
            $query->where('type', $request->input('type'));
        }

        if ($request->has('per_page')) {
            return response()->json($query->paginate((int) $request->per_page));
        }

        return response()->json($query->orderBy('name')->get());
    }

    public function store(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'name' => ['required', 'string', 'max:255', Rule::unique('crop_varieties', 'name')],
            'type' => ['nullable', 'string', 'max:100'],
            'code' => ['nullable', 'string', 'max:100', Rule::unique('crop_varieties', 'code')],
            'description' => ['nullable', 'string'],
        ]);
        $validated['created_by'] = $request->user()?->id;

        return response()->json(CropVariety::create($validated)->loadCount('crops'), 201);
    }

    public function show(CropVariety $cropVariety): JsonResponse
    {
        return response()->json($cropVariety->loadCount('crops')->load('crops:id,crop_name,crop_variety_id'));
    }

    public function update(Request $request, CropVariety $cropVariety): JsonResponse
    {
        $validated = $request->validate([
            'name' => ['sometimes', 'required', 'string', 'max:255', Rule::unique('crop_varieties', 'name')->ignore($cropVariety->id)],
            'type' => ['sometimes', 'nullable', 'string', 'max:100'],
            'code' => ['sometimes', 'nullable', 'string', 'max:100', Rule::unique('crop_varieties', 'code')->ignore($cropVariety->id)],
            'description' => ['sometimes', 'nullable', 'string'],
        ]);

        $cropVariety->update($validated);
        return response()->json($cropVariety->loadCount('crops'));
    }

    public function destroy(CropVariety $cropVariety): JsonResponse
    {
        $cropVariety->delete();
        return response()->json(null, 204);
    }
}
