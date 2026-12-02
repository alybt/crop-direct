import { DEAL_STATUS_LABELS } from "@/shared/constants";
import type { CycleScope } from "@/shared/lib/cycle-scope";
import type { CycleProfitShare } from "@/shared/types";
import {
  cyclePuhunan,
  cycleYield,
  dealCycle,
  dealGrossValue,
  dealTransport,
  groupSum,
  roi,
  sumBy,
  totalHarvested,
  totalRemaining,
} from "@/shared/lib/finance";
import { num } from "@/shared/lib/format";

export function cyclePerformance(scope: CycleScope) {
  return scope.cycles
    .map((cycle) => {
      const result = cycle.results?.[0];
      const cycleDeals = scope.deals.filter(
        (deal) =>
          dealCycle(deal)?.id === cycle.id &&
          !["cancelled", "returned"].includes(deal.status ?? ""),
      );
      const localRevenue = (cycle.stocks ?? []).reduce(
        (total, stock) =>
          total +
          (stock.local_buys ?? []).reduce(
            (sum, buy) => sum + num(buy.quantity) * num(buy.price_per_kg),
            0,
          ),
        0,
      );
      const dealRevenue = sumBy(cycleDeals, (deal) => dealGrossValue(deal));
      const revenue = result ? num(result.total_revenue) : localRevenue + dealRevenue;
      const transport = result
        ? num(result.total_transport_cost)
        : sumBy(cycleDeals, (deal) => dealTransport(deal));
      const puhunan = cyclePuhunan(cycle);
      const net = result ? num(result.final_net_profit) : revenue - puhunan - transport;
      return {
        cycle,
        finalized: Boolean(result),
        revenue,
        puhunan,
        transport,
        net,
        margin: revenue > 0 ? (net / revenue) * 100 : 0,
        returnOnInvestment: roi(net, puhunan),
        harvested: totalHarvested(cycle.stocks),
        remaining: totalRemaining(cycle.stocks),
        yieldKg: cycleYield(cycle),
        deals: cycleDeals.length,
      };
    })
    .sort((a, b) => (a.cycle.date_from ?? "").localeCompare(b.cycle.date_from ?? ""));
}

export function financialTotals(performance: ReturnType<typeof cyclePerformance>) {
  const revenue = sumBy(performance, (entry) => entry.revenue);
  const puhunan = sumBy(performance, (entry) => entry.puhunan);
  const transport = sumBy(performance, (entry) => entry.transport);
  const net = sumBy(performance, (entry) => entry.net);
  return {
    revenue,
    puhunan,
    transport,
    net,
    margin: revenue > 0 ? (net / revenue) * 100 : 0,
    returnOnInvestment: roi(net, puhunan),
  };
}

export function expenseCategories(scope: CycleScope) {
  const expenses = scope.cycles.flatMap((cycle) => cycle.expenses ?? []);
  return groupSum(expenses, (expense) => expense.category ?? "Uncategorized", (expense) =>
    num(expense.amount),
  );
}

export function dealStatusMix(scope: CycleScope) {
  const groups = new Map<string, number>();
  for (const deal of scope.deals) {
    const label = DEAL_STATUS_LABELS[deal.status ?? "pending_downpayment"] ?? "Other";
    groups.set(label, (groups.get(label) ?? 0) + 1);
  }
  return [...groups.entries()].map(([label, value]) => ({ label, value }));
}

export function monthlyDealValue(scope: CycleScope) {
  const groups = new Map<string, { label: string; month: string; value: number }>();
  const formatter = new Intl.DateTimeFormat("en-PH", { month: "short", year: "2-digit" });
  for (const deal of scope.deals) {
    if (!deal.delivery_date) continue;
    const parsed = new Date(deal.delivery_date);
    if (Number.isNaN(parsed.getTime())) continue;
    const month = `${parsed.getFullYear()}-${String(parsed.getMonth() + 1).padStart(2, "0")}`;
    const entry = groups.get(month) ?? { label: formatter.format(parsed), month, value: 0 };
    entry.value += dealGrossValue(deal);
    groups.set(month, entry);
  }
  return [...groups.values()];
}

export function profitShareAmount(net: number, share: CycleProfitShare) {
  return (net * num(share.percentage)) / 100;
}
