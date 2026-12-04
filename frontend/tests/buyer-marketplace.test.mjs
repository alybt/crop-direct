import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import ts from "typescript";

// Transpile the three modules used by these tests without a browser or Next.js server.
function loadModule(path, dependencies = {}) {
  const source = fs.readFileSync(new URL(path, import.meta.url), "utf8");
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS },
  });
  const compiled = { exports: {} };
  const loadDependency = (id) => {
    assert.ok(Object.hasOwn(dependencies, id), `Unexpected import: ${id}`);
    return dependencies[id];
  };
  new Function("module", "exports", "require", outputText)(compiled, compiled.exports, loadDependency);
  return compiled.exports;
}

const format = loadModule("../shared/lib/format.ts");
const finance = loadModule("../shared/lib/finance.ts", { "@/shared/lib/format": format });
const { matchesMarketFilters, scoreListing, emptyBuyerRequirements } = loadModule(
  "../features/marketplace/lib/buyer-matching.ts",
  { "@/shared/lib/format": format, "@/shared/lib/finance": finance },
);

const filters = { minimumKg: "", maximumPrice: "", logistics: "all" };
const lot = {
  quantity_kg: "80",
  asking_price_per_kg: "55",
  minimum_bid_per_kg: "60",
  stock: { quantity_remaining_kg: "50", cycle: { crop: { crop_name: "Mango", variety: { name: "Carabao" } } } },
};

test("weight filters use available single-stock and reserved mixed-lot quantities", () => {
  assert.equal(matchesMarketFilters(lot, { ...filters, minimumKg: "51" }), false);
  assert.equal(matchesMarketFilters(lot, { ...filters, minimumKg: "50" }), true);
  const mixedLot = { ...lot, components: [{ quantity_kg: "50" }, { quantity_kg: "30" }] };
  assert.equal(matchesMarketFilters(mixedLot, { ...filters, minimumKg: "80" }), true);
});

test("price filters respect the bid floor and logistics distinguishes pickup and delivery", () => {
  assert.equal(matchesMarketFilters(lot, { ...filters, maximumPrice: "59" }), false);
  assert.equal(matchesMarketFilters(lot, { ...filters, maximumPrice: "60", logistics: "pickup" }), true);
  const delivered = { ...lot, is_transportation_avail: true };
  assert.equal(matchesMarketFilters(delivered, { ...filters, logistics: "pickup" }), false);
  assert.equal(matchesMarketFilters(delivered, { ...filters, logistics: "delivery" }), true);
});

test("forecasts remain in buyer matching without counting as biddable stock", () => {
  const forecast = {
    ...lot,
    stock: null,
    forecast_cycle_id: 1,
    forecast_cycle: lot.stock.cycle,
    bidding_closed: true,
  };
  assert.equal(matchesMarketFilters(forecast, filters), true);
  assert.equal(matchesMarketFilters(forecast, { ...filters, minimumKg: "1" }), false);
  assert.equal(matchesMarketFilters(forecast, { ...filters, maximumPrice: "65" }), false);
  const match = scoreListing(forecast, { ...emptyBuyerRequirements, variety: "Carabao" }, "2026-12-04");
  assert.equal(match?.label, "Exact match");
});
