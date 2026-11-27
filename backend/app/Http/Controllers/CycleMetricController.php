<?php

namespace App\Http\Controllers;

use App\Models\Cycle;
use App\Models\CycleMetric;
use App\Models\Deal;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class CycleMetricController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        $query = CycleMetric::with('cycle');
        if ($sellerId = $request->attributes->get('seller_id')) {
            $query->whereHas('cycle', fn ($cycle) => $cycle->where('farmer_id', $sellerId));
        }

        if ($request->filled('cycle_id')) {
            $query->where('cycle_id', $request->cycle_id);
        }

        if ($request->has('per_page')) {
            return response()->json($query->paginate((int) $request->per_page));
        }

        return response()->json($query->get());
    }

    public function store(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'cycle_id' => 'required|exists:cycles,id',
            'cost_per_tree' => 'nullable|numeric|min:0',
            'yield_per_tree_kg' => 'nullable|numeric|min:0',
            'cost_per_kg' => 'nullable|numeric|min:0',
            'break_even_price_per_kg' => 'nullable|numeric|min:0',
            'average_selling_price_per_kg' => 'nullable|numeric|min:0',
            'net_income' => 'nullable|numeric',
            'net_income_per_tree' => 'nullable|numeric',
            'profit_margin_percentage' => 'nullable|numeric',
        ]);

        $metric = CycleMetric::create($validated);

        return response()->json($metric->load('cycle'), 201);
    }

    /**
     * Recompute the reference-spreadsheet metrics from the cycle's own records.
     * The newest snapshot is kept so the UI can show a single current result.
     */
    public function recalculate(Cycle $cycle): JsonResponse
    {
        $cycle->load([
            'expenses.items',
            'results',
            'stocks.localBuys',
            'calculator',
        ]);

        $expenses = $cycle->expenses->sum(
            fn ($expense) => $expense->items->isNotEmpty()
                ? (float) $expense->items->sum('total_amount')
                : (float) $expense->amount,
        );

        $harvested = (float) $cycle->stocks->sum('quantity_harvested_kg');
        $yieldKg = $harvested > 0
            ? $harvested
            : (float) ($cycle->calculator?->expected_yield_kg ?? 0);
        $trees = (float) ($cycle->tree_count ?? 0);

        $deals = Deal::with(['offer.listing', 'adjustments'])
            ->whereHas('offer.listing.stock', fn ($query) => $query->where('cycle_id', $cycle->id))
            ->whereNotIn('status', ['cancelled', 'returned'])
            ->get();

        $localRevenue = $cycle->stocks->flatMap(
            fn ($stock) => $stock->localBuys,
        )->sum(fn ($buy) => (float) $buy->quantity * (float) $buy->price_per_kg);

        $dealRevenue = $deals->sum(function (Deal $deal) {
            $price = (float) (
                $deal->agreed_price_per_kg
                ?: $deal->agree_price_per_kg
                ?: $deal->offer?->offered_price_per_kg
                ?: 0
            );

            return $price * (float) ($deal->offer?->listing?->quantity_kg ?? 0);
        });

        $result = $cycle->results->first();
        $revenue = $result && $result->total_revenue !== null
            ? (float) $result->total_revenue
            : $localRevenue + $dealRevenue;

        $transport = $result && $result->total_transport_cost !== null
            ? (float) $result->total_transport_cost
            : $deals->flatMap(fn (Deal $deal) => $deal->adjustments)
                ->filter(fn ($adjustment) => str_starts_with(
                    strtolower(trim((string) $adjustment->reason)),
                    '[transport]',
                ))
                ->sum(fn ($adjustment) => (float) $adjustment->revised_price);

        $netIncome = $result && $result->final_net_profit !== null
            ? (float) $result->final_net_profit
            : $revenue - $expenses - $transport;

        $round = fn ($value) => round($value, 2);
        $divide = fn ($value, $by) => $by > 0 ? $round($value / $by) : 0;

        $values = [
            'cost_per_tree' => $divide($expenses, $trees),
            'yield_per_tree_kg' => $divide($yieldKg, $trees),
            'cost_per_kg' => $divide($expenses, $yieldKg),
            'net_income' => $round($netIncome),
            'net_income_per_tree' => $divide($netIncome, $trees),
            'profit_margin_percentage' => $divide($netIncome * 100, $revenue),
        ];
        $values['break_even_price_per_kg'] = $values['cost_per_kg'];
        $values['average_selling_price_per_kg'] = $divide($revenue, $yieldKg);

        $metric = CycleMetric::updateOrCreate(['cycle_id' => $cycle->id], $values);

        return response()->json($metric->load('cycle'));
    }

    public function show(CycleMetric $cycleMetric): JsonResponse
    {
        return response()->json($cycleMetric->load('cycle'));
    }

    public function update(Request $request, CycleMetric $cycleMetric): JsonResponse
    {
        $validated = $request->validate([
            'cost_per_tree' => 'nullable|numeric|min:0',
            'yield_per_tree_kg' => 'nullable|numeric|min:0',
            'cost_per_kg' => 'nullable|numeric|min:0',
            'break_even_price_per_kg' => 'nullable|numeric|min:0',
            'average_selling_price_per_kg' => 'nullable|numeric|min:0',
            'net_income' => 'nullable|numeric',
            'net_income_per_tree' => 'nullable|numeric',
            'profit_margin_percentage' => 'nullable|numeric',
        ]);

        $cycleMetric->update($validated);

        return response()->json($cycleMetric->load('cycle'));
    }

    public function destroy(CycleMetric $cycleMetric): JsonResponse
    {
        $cycleMetric->delete();

        return response()->json(null, 204);
    }
}
