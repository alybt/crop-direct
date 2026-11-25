<?php

namespace App\Http\Controllers;

use App\Models\CropCategory;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;

class CropCategoryController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        $query = CropCategory::query();

        if ($request->filled('search')) {
            $search = $request->input('search');
            $query->where(function ($query) use ($search) {
                $query->where('name', 'like', "%{$search}%")
                    ->orWhere('slug', 'like', "%{$search}%");
            });
        }

        if ($request->boolean('with_crops')) {
            $query->with('crops');
        }

        if ($request->has('per_page')) {
            return response()->json($query->paginate((int) $request->per_page));
        }

        return response()->json($query->get());
    }

    public function store(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'name' => ['required', 'string', 'max:100', Rule::unique('crop_categories', 'name')],
            'slug' => ['nullable', 'string', 'max:100', Rule::unique('crop_categories', 'slug')],
            'description' => ['nullable', 'string', 'max:255'],
        ]);

        $validated['slug'] ??= Str::slug($validated['name']);

        return response()->json(CropCategory::create($validated), 201);
    }

    public function show(CropCategory $cropCategory): JsonResponse
    {
        return response()->json($cropCategory->load('crops'));
    }

    public function update(Request $request, CropCategory $cropCategory): JsonResponse
    {
        $validated = $request->validate([
            'name' => ['sometimes', 'required', 'string', 'max:100', Rule::unique('crop_categories', 'name')->ignore($cropCategory->id)],
            'slug' => ['sometimes', 'nullable', 'string', 'max:100', Rule::unique('crop_categories', 'slug')->ignore($cropCategory->id)],
            'description' => ['sometimes', 'nullable', 'string', 'max:255'],
        ]);

        if (isset($validated['name']) && ! array_key_exists('slug', $validated)) {
            $validated['slug'] = Str::slug($validated['name']);
        }

        $cropCategory->update($validated);

        return response()->json($cropCategory);
    }

    public function destroy(CropCategory $cropCategory): JsonResponse
    {
        // Crops keep their other details; only the category link is cleared.
        $cropCategory->delete();

        return response()->json(null, 204);
    }
}
