<?php

namespace App\Http\Controllers;

use App\Models\Cycle;
use App\Models\ProductionStage;
use App\Support\BranchAccess;
use Illuminate\Database\Eloquent\Collection;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

class ProductionStageController extends Controller
{
    public function update(Request $request, Cycle $cycle, string $stage): JsonResponse
    {
        $position = array_search($stage, ProductionStage::ORDER, true);
        abort_if($position === false, 404);

        $data = $request->validate([
            'action' => ['required', Rule::in(['start', 'schedule', 'complete', 'correct'])],
            'start_date' => 'required_if:action,start,schedule,correct|prohibited_if:action,complete|date_format:Y-m-d',
            'estimated_duration_days' => 'required_if:action,start,schedule,correct|prohibited_if:action,complete|integer|min:1|max:3652059',
            'actual_end_date' => 'required_if:action,correct|prohibited_if:action,start,schedule|date_format:Y-m-d',
        ]);

        $record = DB::transaction(function () use ($request, $cycle, $stage, $position, $data) {
            $cycle = Cycle::query()->lockForUpdate()->findOrFail($cycle->id);
            if ($cycle->branch_id) {
                BranchAccess::requireOperator($request->user(), (int) $cycle->branch_id, lock: true);
            }
            $sellerId = $request->attributes->get('seller_id');
            abort_if($sellerId !== null && $cycle->farmer_id !== $sellerId, 404);

            $records = $cycle->productionStages()->get()->keyBy('stage');
            $record = $records->get($stage);
            $action = $data['action'];

            if ($action === 'start') {
                self::require(!$record, 'action', 'This stage has already started.');
                $priorStage = ProductionStage::ORDER[$position - 1] ?? null;
                $legacyPosition = array_search($cycle->stage, ProductionStage::ORDER, true);
                if ($priorStage !== null && !$records->has($priorStage)) {
                    self::require(
                        $legacyPosition !== false && $position <= $legacyPosition,
                        'start_date',
                        'Complete the preceding stage first, or start Bagging before starting Maintenance.',
                    );
                }
                foreach (array_slice(ProductionStage::ORDER, 0, $position) as $earlier) {
                    $previousStage = $records->get($earlier);
                    self::require(
                        !$previousStage || $previousStage->actual_end_date !== null || self::mayOverlap($earlier, $stage),
                        'start_date',
                        'Complete '.str_replace('_', ' ', $earlier).' before starting this stage.',
                    );
                }
                $record = $cycle->productionStages()->make(['stage' => $stage]);
            } else {
                self::require($record !== null, 'action', 'Start this stage first.');
                self::require(
                    ($action === 'correct') === (bool) $record->actual_end_date,
                    'action',
                    'Use Correct dates for a completed stage.',
                );
            }

            $previous = $record->exists ? [
                'start_date' => $record->start_date->toDateString(),
                'estimated_duration_days' => $record->estimated_duration_days,
                'expected_end_date' => $record->expected_end_date,
                'actual_end_date' => $record->actual_end_date?->toDateString(),
            ] : null;

            $record->fill(array_intersect_key($data, array_flip(['start_date', 'estimated_duration_days', 'actual_end_date'])));
            $today = ProductionStage::today();
            if ($action === 'complete') {
                $record->actual_end_date = $data['actual_end_date'] ?? $today;
            }
            self::require(
                $record->start_date->year >= 1000 && $record->start_date->toDateString() <= $today,
                'start_date',
                'Enter a start date between January 1, 1000 and today.',
            );
            self::require(
                $record->start_date->addDays($record->estimated_duration_days - 1)->year <= 9999,
                'estimated_duration_days',
                'The expected end date must fall within the supported calendar.',
            );
            if ($record->actual_end_date) {
                self::require(
                    $record->actual_end_date >= $record->start_date && $record->actual_end_date->toDateString() <= $today,
                    'actual_end_date',
                    'Completion must be on or after the start date and on or before today.',
                );
            }

            $records->put($stage, $record);
            $this->validateSequence($records, $stage);

            $allCompleted = $records->count() === count(ProductionStage::ORDER)
                && $records->every(fn (ProductionStage $item) => $item->actual_end_date !== null);
            if (($stage === 'harvest' && $action === 'complete') || ($allCompleted && $action === 'complete')) {
                self::require($cycle->stocks()->exists(), 'actual_end_date', 'Record the harvest in Harvest & Stock before completing the harvest or cycle.');
            }

            if ($previous && $record->isDirty()) {
                $record->revisions = [...($record->revisions ?? []), [
                    ...$previous,
                    'changed_by' => $request->user()->id,
                    'changed_at' => now()->toIso8601String(),
                ]];
            }
            $record->save();

            $currentPosition = array_search($cycle->stage, ProductionStage::ORDER, true);
            if ($currentPosition === false || $position > $currentPosition) {
                $cycle->stage = $stage;
            }
            if ($allCompleted && $cycle->status !== 'archived') {
                $cycle->status = 'ended';
            } elseif (in_array($cycle->status, [null, '', 'planning'], true)) {
                $cycle->status = 'ongoing';
            }
            $cycle->save();

            return $record;
        }, 3);

        return response()->json($record);
    }

    private function validateSequence(Collection $records, string $changedStage): void
    {
        $ordered = ProductionStage::ORDER;
        foreach ($ordered as $index => $earlier) {
            $before = $records->get($earlier);
            if (!$before) {
                continue;
            }
            foreach (array_slice($ordered, $index + 1) as $later) {
                $after = $records->get($later);
                if (!$after || ($changedStage !== $earlier && $changedStage !== $later)) {
                    continue;
                }
                $mayOverlap = self::mayOverlap($earlier, $later);
                $field = $changedStage === $earlier && !$mayOverlap && $before->actual_end_date
                    ? 'actual_end_date' : 'start_date';
                $earliestStart = $mayOverlap ? $before->start_date : ($before->actual_end_date ?? $before->start_date);
                self::require(
                    $after->start_date >= $earliestStart,
                    $field,
                    'The dates conflict with the order of '.$earlier.' and '.$later.'.',
                );
            }
        }
    }

    private static function mayOverlap(string $earlier, string $later): bool
    {
        return $earlier === 'bagging' && $later === 'maintenance';
    }

    private static function require(bool $condition, string $field, string $message): void
    {
        if (!$condition) {
            throw ValidationException::withMessages([$field => $message]);
        }
    }
}
