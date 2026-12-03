<?php

namespace App\Http\Controllers;

use App\Models\YieldCalculationModel;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

class YieldCalculationModelController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        $query = YieldCalculationModel::query()->withCount('crops');

        if ($request->filled('search')) {
            $search = $request->string('search');
            $query->where(function ($query) use ($search) {
                $query->where('code', 'like', "%{$search}%")
                    ->orWhere('name', 'like', "%{$search}%")
                    ->orWhere('description', 'like', "%{$search}%");
            });
        }

        $query->orderBy('name');

        if ($request->has('per_page')) {
            return response()->json($query->paginate((int) $request->per_page));
        }

        return response()->json($query->get());
    }

    public function store(Request $request): JsonResponse
    {
        $this->authorizeStaff($request);

        $model = YieldCalculationModel::create($this->validateData($request));

        return response()->json($model->loadCount('crops'), 201);
    }

    public function show(YieldCalculationModel $yieldCalculationModel): JsonResponse
    {
        return response()->json($yieldCalculationModel->loadCount('crops'));
    }

    public function update(Request $request, YieldCalculationModel $yieldCalculationModel): JsonResponse
    {
        $this->authorizeStaff($request);

        $yieldCalculationModel->update($this->validateData($request, $yieldCalculationModel));

        return response()->json($yieldCalculationModel->fresh()->loadCount('crops'));
    }

    public function destroy(Request $request, YieldCalculationModel $yieldCalculationModel): JsonResponse
    {
        $this->authorizeStaff($request);

        $yieldCalculationModel->delete();

        return response()->json(null, 204);
    }

    /** @return array<string, mixed> */
    private function validateData(Request $request, ?YieldCalculationModel $model = null): array
    {
        $codeRule = Rule::unique('yield_calculation_models', 'code');
        if ($model !== null) {
            $codeRule->ignore($model->id);
        }

        $required = $model === null ? 'required' : 'sometimes';

        return $request->validate([
            'code' => [$required, 'string', 'max:100', $codeRule],
            'name' => [$required, 'string', 'max:255'],
            'description' => ['nullable', 'string'],
            'required_inputs' => ['nullable', 'array'],
            'required_inputs.*' => ['string', 'max:100'],
            'formula_config' => ['nullable', 'array'],
        ]);
    }

    private function authorizeStaff(Request $request): void
    {
        $user = $request->user();
        $isStaff = $user && ($user->role === 'admin' || $user->role === 'assistant' || (method_exists($user, 'hasApprovedRole') && ($user->hasApprovedRole('admin') || $user->hasApprovedRole('assistant'))));
        abort_unless($isStaff, 403, 'Staff access required.');
    }
}
