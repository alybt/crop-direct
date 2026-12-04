<?php

namespace App\Http\Controllers;

use App\Models\YieldCalculationModel;
use App\Services\YieldFormulaEvaluator;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Validator;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

class YieldCalculationModelController extends Controller
{
    public function __construct(private readonly YieldFormulaEvaluator $formulaEvaluator) {}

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

    public function importArtifact(Request $request): JsonResponse
    {
        $this->authorizeAdmin($request);
        $request->validate([
            'file' => ['required', 'file', 'mimes:json,txt', 'max:10240'],
        ]);

        $path = $request->file('file')->getRealPath();
        $content = $path ? file_get_contents($path) : false;
        if (! is_string($content)) {
            throw ValidationException::withMessages(['file' => 'The uploaded model artifact could not be read.']);
        }

        try {
            $artifact = json_decode($content, true, 512, JSON_THROW_ON_ERROR);
        } catch (\JsonException) {
            throw ValidationException::withMessages(['file' => 'The model artifact must contain valid JSON.']);
        }

        if (! is_array($artifact)) {
            throw ValidationException::withMessages(['file' => 'The model artifact must be a JSON object.']);
        }

        $data = Validator::make($artifact, [
            'format' => ['required', 'in:crop-direct-yield-models'],
            'version' => ['required', 'integer', 'in:1'],
            'models' => ['required', 'array', 'min:1', 'max:50'],
            'models.*.code' => ['required', 'string', 'max:100', 'distinct'],
            'models.*.name' => ['required', 'string', 'max:255'],
            'models.*.description' => ['nullable', 'string'],
            'models.*.required_inputs' => ['nullable', 'array'],
            'models.*.required_inputs.*' => ['string', 'max:100'],
            'models.*.formula_config' => ['nullable', 'array'],
        ])->validate();

        foreach ($data['models'] as $index => $modelData) {
            $formula = $modelData['formula_config']['formula'] ?? null;
            if ($formula !== null && (! is_string($formula) || mb_strlen($formula) > 512)) {
                throw ValidationException::withMessages([
                    "models.{$index}.formula_config.formula" => 'The formula must be a string of at most 512 characters.',
                ]);
            }
            $this->validateFormula(
                $formula,
                "models.{$index}.formula_config.formula",
            );
        }

        $counts = DB::transaction(function () use ($data): array {
            $created = 0;
            $updated = 0;
            foreach ($data['models'] as $modelData) {
                $model = YieldCalculationModel::where('code', $modelData['code'])->first();
                $values = [
                    'name' => $modelData['name'],
                    'description' => $modelData['description'] ?? null,
                    'required_inputs' => $modelData['required_inputs'] ?? null,
                    'formula_config' => $modelData['formula_config'] ?? null,
                ];
                if ($model) {
                    $model->update($values);
                    $updated++;
                } else {
                    YieldCalculationModel::create([
                        'code' => $modelData['code'],
                        ...$values,
                    ]);
                    $created++;
                }
            }

            return ['created' => $created, 'updated' => $updated];
        });

        return response()->json($counts + ['total' => $counts['created'] + $counts['updated']]);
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

        $data = $request->validate([
            'code' => [$required, 'string', 'max:100', $codeRule],
            'name' => [$required, 'string', 'max:255'],
            'description' => ['nullable', 'string'],
            'required_inputs' => ['nullable', 'array'],
            'required_inputs.*' => ['string', 'max:100'],
            'formula_config' => ['nullable', 'array'],
            'formula_config.formula' => ['nullable', 'string', 'max:512'],
        ]);

        $this->validateFormula(data_get($data, 'formula_config.formula'), 'formula_config.formula');

        return $data;
    }

    private function validateFormula(mixed $formula, string $field): void
    {
        if (! is_string($formula) || trim($formula) === '') {
            return;
        }

        try {
            $this->formulaEvaluator->validate($formula);
        } catch (\InvalidArgumentException $exception) {
            throw ValidationException::withMessages([$field => $exception->getMessage()]);
        }
    }

    private function authorizeStaff(Request $request): void
    {
        $user = $request->user();
        $isStaff = $user && ($user->role === 'admin' || $user->role === 'assistant' || (method_exists($user, 'hasApprovedRole') && ($user->hasApprovedRole('admin') || $user->hasApprovedRole('assistant'))));
        abort_unless($isStaff, 403, 'Staff access required.');
    }

    private function authorizeAdmin(Request $request): void
    {
        $user = $request->user();
        $isAdmin = $user && ($user->role === 'admin' || (method_exists($user, 'hasApprovedRole') && $user->hasApprovedRole('admin')));
        abort_unless($isAdmin, 403, 'Only administrators can import yield model artifacts.');
    }
}
