<?php

namespace App\Http\Controllers;

use App\Models\HarvestYieldReference;
use App\Services\YieldReferenceAgronomySync;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Arr;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Validator;
use Illuminate\Validation\ValidationException;

class HarvestYieldReferenceController extends Controller
{
    public function __construct(private readonly YieldReferenceAgronomySync $yieldReferenceAgronomySync) {}

    private const CSV_FIELDS = [
        'id',
        'crop_id',
        'crop_variety_id',
        'crop_name',
        'variety_name',
        'region',
        'season',
        'min_yield',
        'max_yield',
        'avg_yield',
        'yield_unit',
        'source',
        'notes',
    ];

    public function index(Request $request): JsonResponse
    {
        $q = HarvestYieldReference::with(['crop:id,crop_name', 'variety:id,name', 'validator:id,first_name,middle_name,last_name,email']);
        if ($request->filled('crop_id')) {
            $q->where('crop_id', (int) $request->crop_id);
        }
        if ($request->filled('crop_variety_id')) {
            $q->where('crop_variety_id', (int) $request->crop_variety_id);
        }
        if ($request->filled('region')) {
            $q->where('region', 'like', '%'.$request->string('region').'%');
        }
        if ($request->filled('validated')) {
            $q->where('is_validated', $request->boolean('validated'));
        }
        if ($request->filled('search')) {
            $s = $request->string('search');
            $q->where(fn ($qq) => $qq->where('crop_name', 'like', "%{$s}%")->orWhere('variety_name', 'like', "%{$s}%")->orWhere('region', 'like', "%{$s}%"));
        }
        $q->orderByDesc('created_at');

        return $request->has('per_page') ? response()->json($q->paginate((int) $request->per_page)) : response()->json($q->get());
    }

    public function show(HarvestYieldReference $harvestYieldReference): JsonResponse
    {
        return response()->json($harvestYieldReference->load(['crop', 'variety', 'validator:id,first_name,middle_name,last_name,email']));
    }

    public function importCsv(Request $request): JsonResponse
    {
        $this->authorizeAdmin($request);
        $request->validate([
            'file' => ['required', 'file', 'mimes:csv,txt', 'max:10240'],
        ]);

        $path = $request->file('file')->getRealPath();
        $handle = $path ? fopen($path, 'r') : false;
        if ($handle === false) {
            throw ValidationException::withMessages(['file' => 'The uploaded CSV file could not be read.']);
        }

        $rows = [];
        $errors = [];
        $seenIds = [];
        $dataRowCount = 0;
        try {
            $headerRow = fgetcsv($handle, null, ',', '"', '');
            if ($headerRow === false || $headerRow === [null]) {
                throw ValidationException::withMessages(['file' => 'The CSV file is empty.']);
            }

            $headers = array_map(
                fn ($header) => strtolower(trim((string) preg_replace('/^\xEF\xBB\xBF/', '', (string) $header))),
                $headerRow,
            );
            if (count(array_unique($headers)) !== count($headers)) {
                throw ValidationException::withMessages(['file' => 'The CSV file contains duplicate column names.']);
            }
            if (! in_array('crop_name', $headers, true)) {
                throw ValidationException::withMessages(['file' => 'The CSV must include a crop_name column.']);
            }

            $unknownHeaders = array_diff($headers, [...self::CSV_FIELDS, 'is_validated']);
            if ($unknownHeaders !== []) {
                throw ValidationException::withMessages([
                    'file' => 'Unsupported CSV columns: '.implode(', ', $unknownHeaders).'.',
                ]);
            }

            $line = 1;
            while (($csvRow = fgetcsv($handle, null, ',', '"', '')) !== false) {
                $line++;
                if ($csvRow === [null] || count(array_filter($csvRow, fn ($value) => trim((string) $value) !== '')) === 0) {
                    continue;
                }
                $dataRowCount++;
                if ($dataRowCount > 2000) {
                    $errors[] = 'The CSV may contain no more than 2,000 data rows.';
                    break;
                }
                if (count($csvRow) !== count($headers)) {
                    $errors[] = "CSV row {$line} has a different number of values than the header.";

                    continue;
                }

                $record = Arr::only(array_combine($headers, $csvRow), self::CSV_FIELDS);
                foreach ($record as $field => $value) {
                    $record[$field] = trim((string) $value) === '' ? null : trim((string) $value);
                }

                $validator = Validator::make($record, [
                    'id' => ['nullable', 'integer', 'exists:harvest_yield_references,id'],
                    'crop_id' => ['nullable', 'integer', 'exists:crops,id'],
                    'crop_variety_id' => ['nullable', 'integer', 'exists:crop_varieties,id'],
                    'crop_name' => ['required', 'string', 'max:255'],
                    'variety_name' => ['nullable', 'string', 'max:255'],
                    'region' => ['nullable', 'string', 'max:255'],
                    'season' => ['nullable', 'string', 'max:100'],
                    'min_yield' => ['nullable', 'numeric', 'min:0'],
                    'max_yield' => ['nullable', 'numeric', 'min:0'],
                    'avg_yield' => ['nullable', 'numeric', 'min:0'],
                    'yield_unit' => ['nullable', 'string', 'max:50'],
                    'source' => ['nullable', 'string', 'max:255'],
                    'notes' => ['nullable', 'string'],
                ]);

                if ($validator->fails()) {
                    $errors[] = "CSV row {$line}: ".$validator->errors()->first();

                    continue;
                }

                $validated = $validator->validated();
                $id = $validated['id'] ?? null;
                if ($id !== null && isset($seenIds[$id])) {
                    $errors[] = "CSV row {$line} repeats reference id {$id}.";

                    continue;
                }
                if ($id !== null) {
                    $seenIds[$id] = true;
                }

                if (blank($validated['yield_unit'] ?? null)) {
                    $validated['yield_unit'] = 'kg/ha';
                }

                $rows[] = [
                    'id' => $id,
                    'data' => Arr::except($validated, ['id']),
                ];
            }
        } finally {
            fclose($handle);
        }

        if ($errors !== []) {
            throw ValidationException::withMessages(['file' => $errors]);
        }
        if ($rows === []) {
            throw ValidationException::withMessages(['file' => 'The CSV contains no importable data rows.']);
        }

        $existingIds = collect($rows)->pluck('id')->filter()->all();
        $previousReferences = HarvestYieldReference::query()->whereIn('id', $existingIds)->get();

        $counts = DB::transaction(function () use ($rows, $previousReferences): array {
            $created = 0;
            $updated = 0;
            $affectedIds = [];
            foreach ($rows as $row) {
                $data = [
                    ...$row['data'],
                    'is_validated' => false,
                    'validated_by' => null,
                    'validated_at' => null,
                ];
                if ($row['id'] !== null) {
                    HarvestYieldReference::whereKey($row['id'])->update($data);
                    $updated++;
                    $affectedIds[] = (int) $row['id'];
                } else {
                    $affectedIds[] = HarvestYieldReference::create($data)->id;
                    $created++;
                }
            }

            $currentReferences = HarvestYieldReference::query()->whereIn('id', $affectedIds)->get();
            $this->yieldReferenceAgronomySync->syncReferences($previousReferences->concat($currentReferences));

            return ['imported' => $created, 'updated' => $updated];
        });

        return response()->json($counts + ['total' => $counts['imported'] + $counts['updated']]);
    }

    public function store(Request $request): JsonResponse
    {
        $this->authorizeStaff($request);
        $data = $this->validateData($request);
        $item = DB::transaction(function () use ($data): HarvestYieldReference {
            $item = HarvestYieldReference::create($data);
            $this->yieldReferenceAgronomySync->syncReferences([$item]);

            return $item;
        });

        return response()->json($item, 201);
    }

    public function update(Request $request, HarvestYieldReference $harvestYieldReference): JsonResponse
    {
        $this->authorizeStaff($request);
        $previousReference = clone $harvestYieldReference;
        DB::transaction(function () use ($harvestYieldReference, $previousReference, $request): void {
            $harvestYieldReference->update($this->validateData($request, false));
            $this->yieldReferenceAgronomySync->syncReferences([$previousReference, $harvestYieldReference]);
        });

        return response()->json($harvestYieldReference->fresh());
    }

    public function validateReference(Request $request, HarvestYieldReference $harvestYieldReference): JsonResponse
    {
        $this->authorizeStaff($request);
        $data = $request->validate(['is_validated' => ['required', 'boolean'], 'notes' => ['nullable', 'string']]);
        $previousReference = clone $harvestYieldReference;
        DB::transaction(function () use ($harvestYieldReference, $previousReference, $data, $request): void {
            $harvestYieldReference->update([
                'is_validated' => $data['is_validated'],
                'validated_by' => $data['is_validated'] ? $request->user()->id : null,
                'validated_at' => $data['is_validated'] ? now() : null,
                'notes' => $data['notes'] ?? $harvestYieldReference->notes,
            ]);
            $this->yieldReferenceAgronomySync->syncReferences([$previousReference, $harvestYieldReference]);
        });

        return response()->json($harvestYieldReference->fresh(['validator:id,first_name,middle_name,last_name,email']));
    }

    public function destroy(Request $request, HarvestYieldReference $harvestYieldReference): JsonResponse
    {
        $this->authorizeStaff($request);
        DB::transaction(function () use ($harvestYieldReference): void {
            $deletedReference = clone $harvestYieldReference;
            $harvestYieldReference->delete();
            $this->yieldReferenceAgronomySync->syncReferences([$deletedReference]);
        });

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

    private function authorizeAdmin(Request $request): void
    {
        $user = $request->user();
        $isAdmin = $user && ($user->role === 'admin' || (method_exists($user, 'hasApprovedRole') && $user->hasApprovedRole('admin')));
        abort_unless($isAdmin, 403, 'Only administrators can import yield data.');
    }
}
