<?php

namespace App\Services;

use App\Models\Crop;
use App\Models\CropAgronomyProfile;
use App\Models\CropVariety;
use App\Models\HarvestYieldReference;

class YieldReferenceAgronomySync
{
    /** @var array<int, int|null> */
    private array $cropVarietyCache = [];

    /** @var array<string, int|null> */
    private array $varietyNameCache = [];

    public function varietyIdForReference(HarvestYieldReference $reference): ?int
    {
        if ($reference->crop_variety_id !== null) {
            return (int) $reference->crop_variety_id;
        }

        if ($reference->crop_id !== null) {
            $cropId = (int) $reference->crop_id;
            if (! array_key_exists($cropId, $this->cropVarietyCache)) {
                $varietyId = Crop::query()->whereKey($cropId)->value('crop_variety_id');
                $this->cropVarietyCache[$cropId] = $varietyId === null ? null : (int) $varietyId;
            }
            $varietyId = $this->cropVarietyCache[$cropId];
            if ($varietyId !== null) {
                return $varietyId;
            }
        }

        // References imported by name only (without a crop_id) still belong to
        // the crop variety, so resolve them through the crop catalogue.
        $cropName = mb_strtolower(trim((string) $reference->crop_name));
        if ($cropName !== '') {
            $cacheKey = 'crop_name:'.$cropName;
            if (! array_key_exists($cacheKey, $this->varietyNameCache)) {
                $varietyIds = Crop::query()
                    ->whereRaw('LOWER(crop_name) = ?', [$cropName])
                    ->whereNotNull('crop_variety_id')
                    ->pluck('crop_variety_id')
                    ->unique()
                    ->values();
                $this->varietyNameCache[$cacheKey] = $varietyIds->count() === 1
                    ? (int) $varietyIds->first()
                    : null;
            }

            if ($this->varietyNameCache[$cacheKey] !== null) {
                return $this->varietyNameCache[$cacheKey];
            }

            // Some imports name the crop after the variety instead of pointing
            // at a crop row. Resolve that name against the variety catalogue too.
            $varietyIds = CropVariety::query()
                ->whereRaw('LOWER(name) = ?', [$cropName])
                ->pluck('id')
                ->unique()
                ->values();
            if ($varietyIds->count() === 1) {
                return $this->varietyNameCache[$cacheKey] = (int) $varietyIds->first();
            }
        }

        $name = mb_strtolower(trim((string) $reference->variety_name));
        if ($name === '') {
            return null;
        }

        if (array_key_exists($name, $this->varietyNameCache)) {
            return $this->varietyNameCache[$name];
        }

        $matches = CropVariety::query()
            ->whereRaw('LOWER(name) = ?', [$name])
            ->pluck('id')
            ->unique()
            ->values();

        return $this->varietyNameCache[$name] = $matches->count() === 1 ? (int) $matches->first() : null;
    }

    /** @param list<int|null> $varietyIds */
    public function syncVarieties(array $varietyIds): void
    {
        foreach (array_unique(array_filter($varietyIds)) as $varietyId) {
            $cropIds = $this->cropIdsForVariety((int) $varietyId);
            if ($cropIds === []) {
                continue;
            }

            $summary = $this->summaryForVariety((int) $varietyId, $cropIds);
            foreach ($cropIds as $cropId) {
                $profile = CropAgronomyProfile::query()->firstOrNew(['crop_id' => $cropId]);
                if (! $profile->exists && $summary === null) {
                    continue;
                }

                $profile->crop_variety_id = $varietyId;
                $profile->yield_reference_summary = $summary;
                $profile->save();
            }
        }
    }

    /** @return list<int> */
    private function cropIdsForVariety(int $varietyId): array
    {
        return Crop::query()
            ->where('crop_variety_id', $varietyId)
            ->orderBy('id')
            ->pluck('id')
            ->map(fn ($id) => (int) $id)
            ->all();
    }

    public function syncCrop(Crop $crop): void
    {
        $varietyId = $crop->crop_variety_id === null ? null : (int) $crop->crop_variety_id;
        $cropIds = $varietyId === null ? [] : $this->cropIdsForVariety($varietyId);
        $summary = $varietyId === null ? null : $this->summaryForVariety($varietyId, $cropIds);
        $profile = CropAgronomyProfile::query()->firstOrNew(['crop_id' => $crop->id]);
        if (! $profile->exists && $summary === null) {
            return;
        }

        $profile->crop_variety_id = $varietyId;
        $profile->yield_reference_summary = $summary;
        $profile->save();
    }

    /** @param iterable<HarvestYieldReference> $references */
    public function syncReferences(iterable $references): void
    {
        $varietyIds = [];
        foreach ($references as $reference) {
            $varietyIds[] = $this->varietyIdForReference($reference);
        }

        $this->syncVarieties($varietyIds);
    }

    /**
     * @param  list<int>  $cropIds
     * @return array<string, array{unit:string,min_yield:float,max_yield:float,avg_yield:float,reference_count:int}>|null
     */
    private function summaryForVariety(int $varietyId, array $cropIds): ?array
    {
        $varietyName = CropVariety::query()->whereKey($varietyId)->value('name');
        $cropNames = $cropIds === []
            ? []
            : Crop::query()
                ->whereIn('id', $cropIds)
                ->pluck('crop_name')
                ->filter(fn ($name) => is_string($name) && trim($name) !== '')
                ->map(fn ($name) => mb_strtolower(trim((string) $name)))
                ->unique()
                ->values()
                ->all();
        $varietyNameKey = is_string($varietyName) ? mb_strtolower(trim($varietyName)) : '';
        $references = HarvestYieldReference::query()
            ->where('is_validated', true)
            ->where(function ($query) use ($varietyId, $cropIds, $varietyNameKey, $cropNames) {
                $query->where('crop_variety_id', $varietyId);
                if ($cropIds !== []) {
                    $query->orWhere(fn ($query) => $query
                        ->whereNull('crop_variety_id')
                        ->whereIn('crop_id', $cropIds));
                }
                if ($cropNames !== []) {
                    $query->orWhere(function ($query) use ($cropNames) {
                        $query->whereNull('crop_variety_id')
                            ->whereNull('crop_id')
                            ->where(function ($query) use ($cropNames) {
                                foreach ($cropNames as $cropName) {
                                    $query->orWhereRaw('LOWER(crop_name) = ?', [$cropName]);
                                }
                            });
                    });
                }
                if ($varietyNameKey !== '') {
                    $query->orWhere(fn ($query) => $query
                        ->whereNull('crop_variety_id')
                        ->whereNull('crop_id')
                        ->where(fn ($query) => $query
                            ->whereRaw('LOWER(variety_name) = ?', [$varietyNameKey])
                            ->orWhereRaw('LOWER(crop_name) = ?', [$varietyNameKey])));
                }
            })
            ->where(fn ($query) => $query->whereNull('region')->orWhereRaw("TRIM(region) = ''"))
            ->where(fn ($query) => $query->whereNull('season')->orWhereRaw("TRIM(season) = ''"))
            ->get();

        $groups = [];
        foreach ($references as $reference) {
            if ($this->varietyIdForReference($reference) !== $varietyId) {
                continue;
            }

            $bucket = $this->yieldUnitBucket($reference->yield_unit);
            if ($bucket === null) {
                continue;
            }

            $values = collect([$reference->min_yield, $reference->max_yield, $reference->avg_yield])
                ->filter(fn ($value) => $value !== null && is_numeric($value))
                ->map(fn ($value) => (float) $value)
                ->values()
                ->all();
            if ($values === []) {
                continue;
            }

            $normalizedUnit = strtolower(preg_replace('/\s+/', '', trim((string) $reference->yield_unit)) ?? '');
            $factor = $bucket === 'per_hectare' && in_array(
                $normalizedUnit,
                ['t/ha', 'ton/ha', 'tons/ha', 'tonne/ha', 'tonnes/ha'],
                true,
            ) ? 1000 : 1;
            $low = min($values) * $factor;
            $high = max($values) * $factor;
            $average = $reference->avg_yield === null
                ? ($low + $high) / 2
                : min($high, max($low, (float) $reference->avg_yield * $factor));

            $groups[$bucket][] = ['low' => $low, 'high' => $high, 'average' => $average];
        }

        if ($groups === []) {
            return null;
        }

        $summary = [];
        foreach ($groups as $bucket => $records) {
            $summary[$bucket] = [
                'unit' => match ($bucket) {
                    'per_hectare' => 'kg/ha',
                    'per_plant_year' => 'kg/plant/year',
                    'per_plant_cycle' => 'kg/plant/cycle',
                    default => 'kg/plant',
                },
                'min_yield' => round(min(array_column($records, 'low')), 3),
                'max_yield' => round(max(array_column($records, 'high')), 3),
                'avg_yield' => round(array_sum(array_column($records, 'average')) / count($records), 3),
                'reference_count' => count($records),
            ];
        }

        return $summary;
    }

    private function yieldUnitBucket(?string $unit): ?string
    {
        $normalized = strtolower(preg_replace('/\s+/', '', trim((string) $unit)) ?? '');

        return match ($normalized) {
            'kg/ha', 'kg/hectare', 'kg/hectares' => 'per_hectare',
            't/ha', 'ton/ha', 'tons/ha', 'tonne/ha', 'tonnes/ha' => 'per_hectare',
            'kg/plant', 'kg/tree' => 'per_plant',
            'kg/plant/year', 'kg/tree/year' => 'per_plant_year',
            'kg/plant/cycle', 'kg/tree/cycle' => 'per_plant_cycle',
            default => null,
        };
    }
}
