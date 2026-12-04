"use client";

import { useEffect, useMemo, useState } from "react";
import { useAuth } from "@/shared/providers/auth-provider";
import { useToast } from "@/shared/providers/toast-provider";
import { useBranchWorkspace } from "@/shared/hooks/use-branch-workspace";
import { useAsync } from "@/shared/hooks/use-async";
import { loadFullCycles } from "@/shared/api/aggregate";
import {
  createCalculator,
  getYieldForecastSettings,
  listCycleMetrics,
  listHarvestYieldReferences,
  recalculateCycleMetrics,
  updateCalculator,
} from "@/shared/api/resources";
import { getErrorMessage } from "@/shared/api/client";
import type { Cycle, CycleMetric } from "@/shared/types";
import {
  breakEvenPrice,
  cyclePuhunan,
  cycleYield,
  grossPayout,
  profitMargin,
  roi,
  targetSellingPrice,
  trueNetProfit,
} from "@/shared/lib/finance";
import { cycleCropNamesLabel, cycleCropSummary } from "@/shared/lib/cycles";
import { buildYieldBasis, estimateYield, forecastCycleYield } from "@/shared/lib/yield-estimate";
import { dateLabel, kg, num, percent, peso } from "@/shared/lib/format";
import { YieldBasisPanel } from "@/features/break-even/components/yield-basis-panel";
import { PageHeader } from "@/shared/ui/page-header";
import { StatCard } from "@/shared/ui/stat-card";
import { Card, CardContent, CardHeader, CardTitle } from "@/shared/ui/card";
import { Badge } from "@/shared/ui/badge";
import { Button } from "@/shared/ui/button";
import { Field, Input, Select } from "@/shared/ui/input";
import { Alert } from "@/shared/ui/alert";
import { PageLoading } from "@/shared/ui/spinner";
import { EmptyState } from "@/shared/ui/empty-state";
import { BarChart } from "@/shared/ui/charts";
import { TBody, TD, TH, THead, TR, TableWrap } from "@/shared/ui/table";
import {
  Calculator,
  ChevronDown,
  Info,
  Leaf,
  Percent,
  RefreshCw,
  TrendingUp,
  Wallet,
} from "@/shared/ui/icons";

export function BreakEvenView() {
  const { user } = useAuth();
  const branchId = useBranchWorkspace();
  const { toast } = useToast();

  const { data: cycles, loading, error, refetch } = useAsync<Cycle[]>(
    () => (user ? loadFullCycles(user.id, branchId) : Promise.resolve([])),
    [user?.id, branchId],
  );
  const {
    data: forecastSettings,
    error: forecastSettingsError,
  } = useAsync(getYieldForecastSettings, []);
  const {
    data: validatedYieldReferences,
    error: yieldReferencesError,
  } = useAsync(() => listHarvestYieldReferences({ validated: true }), []);

  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [yieldInput, setYieldInput] = useState("");
  const [profitInput, setProfitInput] = useState("");
  const [transportInput, setTransportInput] = useState("0");
  const [forecastPriceInput, setForecastPriceInput] = useState("");
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [metrics, setMetrics] = useState<CycleMetric | null>(null);
  const [metricsBusy, setMetricsBusy] = useState(false);
  const [metricsError, setMetricsError] = useState<string | null>(null);

  useEffect(() => {
    if (cycles && cycles.length > 0 && !cycles.some((cycle) => cycle.id === selectedId)) {
      setSelectedId(cycles[0].id);
    }
  }, [cycles, selectedId]);

  const cycle = cycles?.find((item) => item.id === selectedId) ?? null;

  // Plants x yield-per-plant basis, learned from the manager's own finished cycles.
  const yieldBasis = useMemo(
    () => buildYieldBasis(cycle, cycles ?? [], validatedYieldReferences ?? []),
    [cycle, cycles, validatedYieldReferences],
  );
  const yieldEstimate = useMemo(() => estimateYield(yieldBasis), [yieldBasis]);
  const cycleForecast = useMemo(
    () => forecastCycleYield(yieldBasis, forecastSettings?.minimum_trend_records ?? 3),
    [yieldBasis, forecastSettings?.minimum_trend_records],
  );

  useEffect(() => {
    if (!cycle) return;
    // Saved target first, then the guided estimate, then whatever was harvested.
    const saved = num(cycle.calculator?.expected_yield_kg);
    setYieldInput(
      String(saved > 0 ? saved : (yieldEstimate.expectedKg ?? num(cycleYield(cycle)))),
    );
    setProfitInput(String(num(cycle.calculator?.desired_profit ?? cycle.target_profit ?? 0)));
    setTransportInput("0");
    setForecastPriceInput(
      cycle.calculator?.target_selling_price_per_kg
        ? String(num(cycle.calculator.target_selling_price_per_kg))
        : "",
    );
    setSaveError(null);
  }, [cycle, yieldEstimate]);

  const cycleId = cycle?.id ?? null;

  useEffect(() => {
    let active = true;
    setMetrics(null);
    setMetricsError(null);

    if (!cycleId) return;

    listCycleMetrics({ cycle_id: cycleId })
      .then((items) => {
        if (active) setMetrics(items[items.length - 1] ?? null);
      })
      .catch((reason: unknown) => {
        if (active) setMetricsError(getErrorMessage(reason));
      });

    return () => {
      active = false;
    };
  }, [cycleId]);

  async function handleRecalculate() {
    if (!cycle) return;
    setMetricsBusy(true);
    setMetricsError(null);
    try {
      const result = await recalculateCycleMetrics(cycle.id);
      setMetrics(result);
      refetch();
      toast({ title: "Metrics recalculated", variant: "success" });
    } catch (reason: unknown) {
      setMetricsError(getErrorMessage(reason));
    } finally {
      setMetricsBusy(false);
    }
  }

  const puhunan = cycle ? cyclePuhunan(cycle) : 0;
  const yieldKg = Number(yieldInput) || 0;
  const desiredProfit = Number(profitInput) || 0;
  const transport = Number(transportInput) || 0;

  const breakEven = breakEvenPrice(puhunan, yieldKg);
  const fullBreakEven = breakEvenPrice(puhunan + transport, yieldKg);
  const targetPrice = targetSellingPrice(puhunan + transport, desiredProfit, yieldKg);
  const projectedRevenue = grossPayout(targetPrice, yieldKg);
  const projectedNet = trueNetProfit(projectedRevenue, puhunan, transport);
  const projectedRoi = roi(projectedNet, puhunan);
  const projectedMargin = profitMargin(projectedNet, projectedRevenue);
  const forecastPrice = Number(forecastPriceInput) || 0;
  const forecastScenarios =
    cycleForecast.complete &&
    cycleForecast.lowKg !== null &&
    cycleForecast.expectedKg !== null &&
    cycleForecast.highKg !== null
      ? [
          { label: "Conservative", yieldKg: cycleForecast.lowKg },
          { label: "Expected", yieldKg: cycleForecast.expectedKg },
          { label: "Optimistic", yieldKg: cycleForecast.highKg },
        ].map((scenario) => ({
          ...scenario,
          net: trueNetProfit(
            grossPayout(forecastPrice, scenario.yieldKg),
            puhunan,
            transport,
          ),
        }))
      : [];

  const scenarios = (() => {
    if (yieldKg <= 0) return [];
    const prices = [
      { label: "Break-even", price: fullBreakEven },
      { label: "10% below target", price: targetPrice * 0.9 },
      { label: "Target", price: targetPrice },
      { label: "10% above target", price: targetPrice * 1.1 },
      { label: "20% above target", price: targetPrice * 1.2 },
    ];
    return prices.map((scenario) => {
      const revenue = grossPayout(scenario.price, yieldKg);
      const net = trueNetProfit(revenue, puhunan, transport);
      return {
        ...scenario,
        revenue,
        net,
        roi: roi(net, puhunan),
        margin: profitMargin(net, revenue),
      };
    });
  })();

  const chartData = [
    { label: "Puhunan", value: puhunan, color: "#15803d" },
    { label: "Transport", value: transport, color: "#f59e0b" },
    { label: "Desired profit", value: Math.max(0, desiredProfit), color: "#7c3aed" },
  ];

  async function handleSave() {
    if (!cycle) return;
    setSaving(true);
    setSaveError(null);
    try {
      const payload = {
        desired_profit: desiredProfit,
        expected_yield_kg: yieldKg,
        target_selling_price_per_kg: targetPrice,
        projected_roi_percentage: projectedRoi,
      };
      if (cycle.calculator) {
        await updateCalculator(cycle.calculator.id, payload);
      } else {
        await createCalculator({ cycle_id: cycle.id, ...payload });
      }
      toast({
        title: "Pricing target saved",
        description: `${peso(targetPrice)} per kilo at ${kg(yieldKg)} expected yield.`,
        variant: "success",
      });
      refetch();
    } catch (reason: unknown) {
      setSaveError(getErrorMessage(reason));
    } finally {
      setSaving(false);
    }
  }

  if (loading && !cycles) {
    return <PageLoading label="Loading break-even inputs…" />;
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Price planning"
        title="Break-even calculator"
        description="Use your recorded puhunan and expected harvest to find the lowest safe price per kilo — then add the profit you actually want."
        actions={
          <>
            <Button
              variant="outline"
              onClick={handleRecalculate}
              loading={metricsBusy}
              disabled={!cycle}
            >
              <RefreshCw size={14} /> Recalculate metrics
            </Button>
            <Button onClick={handleSave} loading={saving} disabled={!cycle || yieldKg <= 0}>
              <Calculator size={15} /> Save target
            </Button>
          </>
        }
      />

      {error ? (
        <Alert tone="error" title="Could not load cycles">
          {error}
        </Alert>
      ) : null}

      {cycles && cycles.length === 0 ? (
        <EmptyState
          icon={<Wallet size={22} />}
          title="No cycle to price yet"
          description="Create a production cycle and record expenses first. The calculator needs puhunan and expected yield."
        />
      ) : null}

      {cycle ? (
        <>
          <Card>
            <CardContent className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
              <div className="w-full sm:max-w-sm">
                <Field label="Cycle">
                  <div className="relative">
                    <Select
                      value={selectedId ?? ""}
                      onChange={(event) => setSelectedId(Number(event.target.value))}
                    >
                      {(cycles ?? []).map((item) => (
                        <option key={item.id} value={item.id}>
                          {cycleCropNamesLabel(item)} · {dateLabel(item.date_from)}
                        </option>
                      ))}
                    </Select>
                    <ChevronDown
                      className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-stone-500"
                      size={16}
                    />
                  </div>
                </Field>
              </div>
              <div className="flex flex-wrap gap-2">
                <Badge tone="stone">Puhunan {peso(puhunan)}</Badge>
                <Badge tone="stone">
                  <Leaf size={12} /> {cycleCropSummary(cycle)}
                </Badge>
                <Badge tone={cycle.calculator ? "emerald" : "amber"} dot>
                  {cycle.calculator ? "Target saved" : "Not saved yet"}
                </Badge>
              </div>
            </CardContent>
          </Card>

          {saveError ? <Alert tone="error">{saveError}</Alert> : null}

          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard
              label="Break-even price"
              value={`${peso(breakEven)} / kg`}
              hint="Puhunan ÷ expected yield"
              icon={<Calculator size={17} />}
            />
            <StatCard
              label="With transport"
              value={`${peso(fullBreakEven)} / kg`}
              hint="Includes delivery cost"
              icon={<Wallet size={17} />}
              tone="mango"
            />
            <StatCard
              label="Target selling price"
              value={`${peso(targetPrice)} / kg`}
              hint={`For ${peso(desiredProfit)} desired profit`}
              icon={<TrendingUp size={17} />}
              tone="blue"
            />
            <StatCard
              label="Projected ROI"
              value={percent(projectedRoi)}
              hint={`${percent(projectedMargin)} net margin`}
              icon={<Percent size={17} />}
              tone="violet"
            />
          </div>

          <Card>
            <CardHeader>
              <div>
                <CardTitle>Derived cycle metrics</CardTitle>
                <p className="mt-1 text-sm text-stone-500">
                  Cost per tree, yield per tree, break-even, and net income saved for this cycle.
                </p>
              </div>
              {metrics ? (
                <Badge tone="emerald">Calculated</Badge>
              ) : (
                <Badge tone="amber">Not calculated</Badge>
              )}
            </CardHeader>
            <CardContent>
              {metricsError ? <Alert tone="error">{metricsError}</Alert> : null}
              {metrics ? (
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  {[
                    { label: "Cost per tree", value: peso(metrics.cost_per_tree) },
                    { label: "Yield per tree", value: `${kg(metrics.yield_per_tree_kg)} / tree` },
                    { label: "Cost per kg", value: peso(metrics.cost_per_kg) },
                    { label: "Break-even / kg", value: peso(metrics.break_even_price_per_kg) },
                    {
                      label: "Average selling price",
                      value: peso(metrics.average_selling_price_per_kg),
                    },
                    { label: "Net income", value: peso(metrics.net_income) },
                    { label: "Net income per tree", value: peso(metrics.net_income_per_tree) },
                    { label: "Profit margin", value: percent(metrics.profit_margin_percentage) },
                  ].map((item) => (
                    <div key={item.label} className="rounded-xl bg-stone-50 p-4">
                      <p className="text-xs font-medium text-stone-500">{item.label}</p>
                      <p className="mt-1 text-base font-semibold text-stone-900">{item.value}</p>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <p className="text-sm text-stone-500">
                    No saved metrics for this cycle yet. Recalculate to store the reference metrics.
                  </p>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={handleRecalculate}
                    loading={metricsBusy}
                    disabled={!cycle}
                  >
                    <RefreshCw size={14} /> Calculate now
                  </Button>
                </div>
              )}
            </CardContent>
          </Card>

          <div className="grid gap-6 xl:grid-cols-[1fr_1.15fr]">
            <Card>
              <CardHeader>
                <div>
                  <CardTitle>Inputs</CardTitle>
                  <p className="mt-1 text-sm text-stone-500">
                    Adjust the scenario. Nothing is saved until you press Save target.
                  </p>
                </div>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="rounded-xl bg-stone-50 p-4">
                  <div className="flex items-center justify-between text-sm">
                    <span className="font-medium text-stone-600">Recorded puhunan</span>
                    <span className="font-semibold text-stone-900">{peso(puhunan)}</span>
                  </div>
                  <p className="mt-1 text-[11px] text-stone-400">
                    From the expense log in your Puhunan tracker. Update expenses there to change
                    this value.
                  </p>
                </div>

                <YieldBasisPanel
                  key={cycle.id}
                  basis={yieldBasis}
                  savedYieldKg={num(cycle.calculator?.expected_yield_kg)}
                  value={yieldInput}
                  onChange={setYieldInput}
                />

                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="Desired profit (₱)" required>
                    <Input
                      type="number"
                      min="0"
                      step="0.01"
                      value={profitInput}
                      onChange={(event) => setProfitInput(event.target.value)}
                      placeholder="60000"
                    />
                  </Field>
                  <Field
                    label="Transport / delivery cost (₱)"
                    hint="Optional total delivery cost."
                  >
                    <Input
                      type="number"
                      min="0"
                      step="0.01"
                      value={transportInput}
                      onChange={(event) => setTransportInput(event.target.value)}
                      placeholder="0.00"
                    />
                  </Field>
                </div>

                <div>
                  <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-stone-400">
                    Profit presets
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {[10000, 25000, 50000, 100000].map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => setProfitInput(String(preset))}
                        className="rounded-lg border border-stone-200 px-3 py-1.5 text-xs font-semibold text-stone-600 transition hover:border-brand-300 hover:bg-brand-50 hover:text-brand-800"
                      >
                        {peso(preset, 0)}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="rounded-xl border border-brand-200 bg-brand-50 p-4">
                  <p className="text-xs font-semibold uppercase tracking-wide text-brand-700">
                    Formula
                  </p>
                  <p className="mt-1 font-mono text-xs leading-6 text-brand-900">
                    (puhunan + transport + desired profit) ÷ yield = target price per kg
                  </p>
                  <p className="mt-1 text-[11px] text-brand-700">
                    {peso(puhunan)} + {peso(transport)} + {peso(desiredProfit)} ÷ {kg(yieldKg)} ={" "}
                    <strong>{peso(targetPrice)}/kg</strong>
                  </p>
                </div>
              </CardContent>
            </Card>

            <div className="space-y-6">
              <Card>
                <CardHeader>
                  <div>
                    <CardTitle>Projected outcome</CardTitle>
                    <p className="mt-1 text-sm text-stone-500">If you sell the full yield at target.</p>
                  </div>
                  <Badge tone={targetPrice >= fullBreakEven ? "emerald" : "red"}>
                    {targetPrice >= fullBreakEven ? "Above break-even" : "Below break-even"}
                  </Badge>
                </CardHeader>
                <CardContent>
                  <div className="grid grid-cols-2 gap-3">
                    <div className="rounded-xl bg-stone-50 p-4">
                      <p className="text-xs font-medium text-stone-500">Revenue</p>
                      <p className="mt-1 text-xl font-semibold text-stone-900">
                        {peso(projectedRevenue)}
                      </p>
                    </div>
                    <div className="rounded-xl bg-brand-50 p-4">
                      <p className="text-xs font-medium text-brand-700">True net profit</p>
                      <p className="mt-1 text-xl font-semibold text-brand-800">
                        {peso(projectedNet)}
                      </p>
                    </div>
                    <div className="rounded-xl bg-stone-50 p-4">
                      <p className="text-xs font-medium text-stone-500">ROI on puhunan</p>
                      <p className="mt-1 text-xl font-semibold text-stone-900">
                        {percent(projectedRoi)}
                      </p>
                    </div>
                    <div className="rounded-xl bg-stone-50 p-4">
                      <p className="text-xs font-medium text-stone-500">Net margin</p>
                      <p className="mt-1 text-xl font-semibold text-stone-900">
                        {percent(projectedMargin)}
                      </p>
                    </div>
                  </div>

                  <div className="mt-5">
                    <BarChart data={chartData} height={150} />
                    <p className="mt-2 text-center text-[11px] text-stone-400">
                      Where each peso of the target price goes.
                    </p>
                  </div>
                </CardContent>
              </Card>

              {forecastSettingsError ? (
                <Alert tone="error" title="Could not load forecast controls">
                  {forecastSettingsError}
                </Alert>
              ) : yieldReferencesError ? (
                <Alert tone="error" title="Could not load validated yield references">
                  {yieldReferencesError}
                </Alert>
              ) : !forecastSettings || !validatedYieldReferences ? (
                <Card>
                  <CardContent>
                    <p className="text-sm text-stone-500">Loading AI forecast settings and data…</p>
                  </CardContent>
                </Card>
              ) : !forecastSettings.enabled ? (
                <Alert tone="info" title="Forecast disabled by an administrator">
                  Your cycle calculator and break-even tools are still available.
                </Alert>
              ) : (
                <Card>
                  <CardHeader>
                    <div>
                      <CardTitle>AI-assisted yield &amp; profit forecast</CardTitle>
                      <p className="mt-1 text-sm text-stone-500">
                        Uses completed same-crop harvests and your recorded cycle costs.
                      </p>
                    </div>
                    <Badge
                      tone={
                        cycleForecast.model === "trend"
                          ? "emerald"
                          : cycleForecast.model === "incomplete"
                            ? "amber"
                            : "blue"
                      }
                    >
                      {cycleForecast.model === "trend"
                        ? "Trend model"
                        : cycleForecast.model === "historical-average"
                          ? "History"
                          : cycleForecast.model === "reference"
                            ? "Reference"
                            : cycleForecast.model === "mixed"
                              ? "Mixed data"
                              : "Needs data"}
                    </Badge>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    <Field
                      label="Assumed selling price (₱/kg)"
                      hint="Enter a likely offer or market price. CropDirect does not predict prices."
                    >
                      <Input
                        type="number"
                        min="0"
                        step="0.01"
                        value={forecastPriceInput}
                        onChange={(event) => setForecastPriceInput(event.target.value)}
                        placeholder="e.g. 80"
                      />
                    </Field>

                    {forecastScenarios.length > 0 ? (
                      <>
                        <div className="grid gap-3 sm:grid-cols-3">
                          {forecastScenarios.map((scenario) => (
                            <div key={scenario.label} className="rounded-xl bg-stone-50 p-4">
                              <p className="text-xs font-medium text-stone-500">
                                {scenario.label}
                              </p>
                              <p className="mt-1 text-sm font-semibold text-stone-900">
                                {kg(scenario.yieldKg, 0)}
                              </p>
                              <p className="text-[11px] text-stone-500">estimated yield</p>
                              <p
                                className={`mt-3 text-sm font-semibold ${
                                  scenario.net >= 0 ? "text-emerald-700" : "text-red-600"
                                }`}
                              >
                                {forecastPrice > 0 ? peso(scenario.net) : "—"}
                              </p>
                              <p className="text-[11px] text-stone-500">estimated net profit</p>
                            </div>
                          ))}
                        </div>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() =>
                            setYieldInput(String(cycleForecast.expectedKg ?? ""))
                          }
                        >
                          <Leaf size={14} /> Use expected yield in calculator
                        </Button>
                      </>
                    ) : (
                      <Alert tone="info" title="Not enough yield data yet">
                        Add plant counts and recorded harvests to completed cycles for these crops.
                        A starter reference can be used when one is available.
                      </Alert>
                    )}

                    <p className="text-xs leading-5 text-stone-500">
                      {cycleForecast.model === "trend"
                        ? `A local linear trend uses ${forecastSettings.minimum_trend_records}+ completed records per crop and keeps the forecast within observed yields (${cycleForecast.recordsUsed} records used).`
                        : cycleForecast.model === "historical-average"
                          ? `Using the historical average from ${cycleForecast.recordsUsed} completed crop-cycle record${cycleForecast.recordsUsed === 1 ? "" : "s"}; more cycles are needed to estimate a trend.`
                          : cycleForecast.model === "reference"
                            ? "Using validated admin references or starter crop references because farm harvest history is unavailable."
                            : cycleForecast.model === "mixed"
                              ? `Combines ${cycleForecast.recordsUsed} completed crop-cycle records with validated or starter references where farm history is missing.`
                              : "Forecasts are estimates, not guarantees. Record completed harvests to build a useful forecast."}
                    </p>
                  </CardContent>
                </Card>
              )}

              <Card>
                <CardHeader>
                  <div>
                    <CardTitle>Price ladder</CardTitle>
                    <p className="mt-1 text-sm text-stone-500">
                      How profit changes as the selling price moves.
                    </p>
                  </div>
                </CardHeader>
                <CardContent className="px-0 pb-0 pt-3">
                  <TableWrap>
                    <THead>
                      <TR>
                        <TH>Scenario</TH>
                        <TH>Price / kg</TH>
                        <TH>Net profit</TH>
                        <TH>ROI</TH>
                      </TR>
                    </THead>
                    <TBody>
                      {scenarios.map((scenario) => (
                        <TR key={scenario.label}>
                          <TD className="font-medium text-stone-800">{scenario.label}</TD>
                          <TD>{peso(scenario.price)}</TD>
                          <TD
                            className={
                              scenario.net >= 0
                                ? "font-semibold text-emerald-700"
                                : "font-semibold text-red-600"
                            }
                          >
                            {peso(scenario.net)}
                          </TD>
                          <TD>{percent(scenario.roi)}</TD>
                        </TR>
                      ))}
                    </TBody>
                  </TableWrap>
                  {scenarios.length === 0 ? (
                    <p className="px-5 pb-5 text-xs text-stone-400">
                      Enter an expected yield to see scenarios.
                    </p>
                  ) : null}
                </CardContent>
              </Card>
            </div>
          </div>

          <Alert tone="info" title="How this is used">
            The break-even price is the floor for offer comparison. In the marketplace, each buyer
            offer is checked against this floor after allocating puhunan to the kilos being bought.
            <span className="mt-1 flex items-center gap-1.5 text-xs">
              <Info size={13} /> Formulas only — CropDirect does not predict prices.
            </span>
          </Alert>
        </>
      ) : null}
    </div>
  );
}
