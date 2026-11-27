<?php

namespace App\Http\Controllers;

use App\Models\Crop;
use Illuminate\Database\QueryException;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class CropController extends Controller
{
    
    public function index(Request $request): JsonResponse
    {
        $query = Crop::query();

        if ($request->filled('search')) {
            $query->where('crop_name', 'like', "%{$request->search}%");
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
        $validated = $request->validate([
            'crop_name' => 'required|string|max:100|unique:crops,crop_name',
        ]);

        $crop = Crop::create($validated);

        return response()->json($crop, 201);
    }

    public function show(Request $request, Crop $crop): JsonResponse
    {
        return response()->json($request->user('sanctum')?->activeRole() === 'admin' ? $crop->load('cycles') : $crop);
    }

    public function update(Request $request, Crop $crop): JsonResponse
    {
        $validated = $request->validate([
            'crop_name' => 'required|string|max:100|unique:crops,crop_name,' . $crop->id,
        ]);

        $crop->update($validated);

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
}
