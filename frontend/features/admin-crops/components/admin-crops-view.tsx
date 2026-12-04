"use client";

import { useMemo, useRef, useState } from "react";
import { useAuth } from "@/shared/providers/auth-provider";
import { useToast } from "@/shared/providers/toast-provider";
import { useAsync } from "@/shared/hooks/use-async";
import { getErrorMessage } from "@/shared/api/client";
import {
  createCrop, createCropCategory, createCropVariety, createYieldCalculationModel,
  deleteCrop, deleteCropCategory, deleteCropVariety, deleteYieldCalculationModel,
  importYieldCalculationModelArtifact, listCropCategories, listCropVarieties, listCrops, listYieldCalculationModels,
  updateCrop, updateCropCategory, updateCropVariety, updateYieldCalculationModel,
} from "@/shared/api/resources";
import type { Crop, CropAgronomyProfile, CropCategory, CropVariety, HarvestModel, YieldCalculationModel } from "@/shared/types";
import { PageHeader } from "@/shared/ui/page-header";
import { Card, CardContent, CardHeader, CardTitle } from "@/shared/ui/card";
import { Badge } from "@/shared/ui/badge";
import { Button } from "@/shared/ui/button";
import { Field, Input, Select, Textarea } from "@/shared/ui/input";
import { Modal } from "@/shared/ui/modal";
import { Alert } from "@/shared/ui/alert";
import { PageLoading } from "@/shared/ui/spinner";
import { EmptyState } from "@/shared/ui/empty-state";
import { Tabs } from "@/shared/ui/tabs";
import { Leaf, Pencil, Plus, RefreshCw, Trash } from "@/shared/ui/icons";

type MainTab = "crop" | "yields";
type CropTab = "crops" | "varieties" | "categories";
type YieldTab = "prediction" | "models" | "templates";

const yieldModelInputGroups = [
  {
    label: "Crop and planting data",
    options: [
      { value: "age_years", label: "Plant age (years)" },
      { value: "variety_code", label: "Variety code" },
      { value: "tree_count", label: "Tree count" },
      { value: "bearing_count", label: "Bearing count" },
      { value: "bearing_ratio", label: "Bearing ratio" },
      { value: "survival_ratio", label: "Survival ratio" },
      { value: "area_hectares", label: "Area (hectares)" },
      { value: "plants_per_hectare", label: "Plants per hectare" },
    ],
  },
  {
    label: "Yield and crop measurements",
    options: [
      { value: "avg_yield_per_plant_kg", label: "Average yield per plant (kg)" },
      { value: "avg_yield_per_tree_kg", label: "Average yield per tree (kg)" },
      { value: "yield_reference_avg_per_plant_kg", label: "Validated reference average per plant (kg)" },
      { value: "yield_reference_avg_per_plant_year_kg", label: "Validated reference average per plant/year (kg)" },
      { value: "yield_reference_avg_per_plant_cycle_kg", label: "Validated reference average per plant/cycle (kg)" },
      { value: "yield_reference_avg_per_hectare_kg", label: "Validated reference average per hectare (kg)" },
      { value: "avg_harvest_weight_per_unit_kg", label: "Average harvest weight per unit (kg)" },
      { value: "avg_canopy_diameter_m", label: "Average canopy diameter (m)" },
      { value: "standard_canopy_diameter_m", label: "Standard canopy diameter (m)" },
      { value: "base_yield_per_tree_kg", label: "Base yield per tree (kg)" },
      { value: "nuts_per_tree", label: "Nuts per tree" },
      { value: "copra_conversion_factor", label: "Copra conversion factor" },
      { value: "standard_yield_kg_per_ha", label: "Standard yield (kg/ha)" },
      { value: "expected_yield_kg_per_ha", label: "Expected yield (kg/ha)" },
      { value: "expected_yield_kg", label: "Expected yield (kg)" },
    ],
  },
  {
    label: "Validated yield reference ranges",
    options: [
      { value: "yield_reference_min_per_plant_kg", label: "Reference minimum per plant (kg)" },
      { value: "yield_reference_max_per_plant_kg", label: "Reference maximum per plant (kg)" },
      { value: "yield_reference_min_per_plant_year_kg", label: "Reference minimum per plant/year (kg)" },
      { value: "yield_reference_max_per_plant_year_kg", label: "Reference maximum per plant/year (kg)" },
      { value: "yield_reference_min_per_plant_cycle_kg", label: "Reference minimum per plant/cycle (kg)" },
      { value: "yield_reference_max_per_plant_cycle_kg", label: "Reference maximum per plant/cycle (kg)" },
      { value: "yield_reference_min_per_hectare_kg", label: "Reference minimum per hectare (kg)" },
      { value: "yield_reference_max_per_hectare_kg", label: "Reference maximum per hectare (kg)" },
    ],
  },
  {
    label: "Adjustment factors",
    options: [
      { value: "management_multiplier", label: "Management multiplier" },
      { value: "weather_multiplier", label: "Weather multiplier" },
      { value: "loss_multiplier", label: "Loss multiplier" },
    ],
  },
] as const;
const yieldFormulaVariableAliases: Record<string, string> = {
  expected_yield_kg: "expected",
  canopy_factor: "canopy",
  weather_multiplier: "weather",
  management_multiplier: "management",
};
const yieldFormulaInputKeys = new Map<string, string>([
  ...yieldModelInputGroups.flatMap((group) =>
    group.options
      .filter(({ value }) => value !== "variety_code")
      .map(({ value }) => [value, value] as const),
  ),
  ["canopy_factor", "canopy_factor"],
  ...Object.entries(yieldFormulaVariableAliases).map(([input, alias]) => [alias, input] as const),
]);
const yieldFormulaVariables = [
  ...yieldModelInputGroups.flatMap((group) => group.options.filter(({ value }) => value !== "variety_code")),
  { value: "canopy_factor", label: "Canopy factor (derived)" },
].map(({ value, label }) => ({ value: yieldFormulaVariableAliases[value] ?? value, label }));
const yieldFormulaOperators = [
  { value: " = ", label: "=" },
  { value: " + ", label: "+" },
  { value: " - ", label: "-" },
  { value: " * ", label: "*" },
  { value: " / ", label: "/" },
  { value: " ^ ", label: "^" },
  { value: "(", label: "(" },
  { value: ")", label: ")" },
] as const;
const yieldFormulaTokens = new Set<string>([
  ...yieldFormulaVariables.map(({ value }) => value),
  ...yieldFormulaOperators.map(({ value }) => value),
]);

function getRequiredInputsFromFormula(formula: string): string[] {
  const identifiers = formula.split(/[\r\n;]+/).flatMap((line) => {
    const assignment = line.match(/^[A-Za-z_][A-Za-z0-9_]*\s*=\s*(.*)$/);
    return (assignment?.[1] ?? line).match(/[A-Za-z_][A-Za-z0-9_]*/g) ?? [];
  });

  return [...new Set(identifiers
    .map((identifier) => yieldFormulaInputKeys.get(identifier))
    .filter((input): input is string => input !== undefined))];
}

export function AdminCropsView({
  initialMainTab = "crop",
  initialCropTab = "crops",
  initialYieldTab = "prediction",
  productionTemplatesContent = null,
  yieldPredictionContent = null,
}: {
  initialMainTab?: MainTab;
  initialCropTab?: CropTab;
  initialYieldTab?: YieldTab;
  productionTemplatesContent?: React.ReactNode;
  yieldPredictionContent?: React.ReactNode;
} = {}) {
  const { user, isStaff } = useAuth();
  const canManageYieldArtifact = (user?.active_role ?? user?.role) === "admin";
  const [mainTab, setMainTab] = useState<MainTab>(initialMainTab);
  const [cropTab, setCropTab] = useState<CropTab>(initialCropTab);
  const [yieldTab, setYieldTab] = useState<YieldTab>(initialYieldTab);
  const { data: categories, loading: lc, error: ec, refetch: rc } = useAsync(() => listCropCategories(), []);
  const { data: varieties, loading: lv, error: ev, refetch: rv } = useAsync(() => listCropVarieties(), []);
  const { data: crops, loading: lcr, error: ecr, refetch: rcr } = useAsync(() => listCrops(), []);
  const { data: yieldModels, loading: ly, error: ey, refetch: ry } = useAsync(() => listYieldCalculationModels(), []);

  if (!user) return null;
  if (!isStaff) return <div className="space-y-4"><PageHeader eyebrow="Administration" title="Crop, Varieties, and Yields" /><Alert tone="warning" title="Staff access required">Only administrators and assistants can manage crop and yield data.</Alert></div>;
  const loading = lc || lv || lcr || ly;
  if (loading && !categories && !varieties && !crops && !yieldModels) return <PageLoading label="Loading crop and yield data..." />;
  const refetchAll = () => { void rc(); void rv(); void rcr(); void ry(); };

  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Administration" title="Crop, Varieties, and Yields" description="Manage crops, production templates, yield prediction data, and yield models."
        actions={<Button variant="outline" size="sm" onClick={refetchAll}><RefreshCw size={14} /> Refresh</Button>} />
      {ec || ev || ecr || ey ? <Alert tone="error" title="Could not load crop data">{ec || ev || ecr || ey}</Alert> : null}
      <div className="flex flex-wrap items-end justify-between gap-x-6 border-b border-stone-200">
        <Tabs
          variant="underline"
          value={mainTab}
          onChange={(value) => setMainTab(value as MainTab)}
          items={[
            { value: "crop", label: "Crop" },
            { value: "yields", label: "Yield" },
          ]}
        />
        {mainTab === "crop" ? (
          <Tabs
            className="ml-auto"
            value={cropTab}
            onChange={(value) => setCropTab(value as CropTab)}
            items={[
              { value: "crops", label: "Crops", count: (crops ?? []).length },
              { value: "varieties", label: "Varieties", count: (varieties ?? []).length },
              { value: "categories", label: "Categories", count: (categories ?? []).length },
            ]}
          />
        ) : (
          <Tabs
            className="ml-auto"
            value={yieldTab}
            onChange={(value) => setYieldTab(value as YieldTab)}
            items={[
              { value: "prediction", label: "Yield Prediction" },
              { value: "models", label: "Yield Models", count: (yieldModels ?? []).length },
              { value: "templates", label: "Production Templates" },
            ]}
          />
        )}
      </div>
      {mainTab === "crop" ? (
        <div>
          {cropTab === "crops" ? <CropsSection items={crops ?? []} categories={categories ?? []} varieties={varieties ?? []} yieldModels={yieldModels ?? []} onChanged={() => { void rcr(); }} /> : null}
          {cropTab === "varieties" ? <VarietiesSection items={varieties ?? []} onChanged={() => { void rv(); void rcr(); }} /> : null}
          {cropTab === "categories" ? <CategoriesSection items={categories ?? []} onChanged={() => { void rc(); void rcr(); }} /> : null}
        </div>
      ) : (
        <div>
          {yieldTab === "prediction" ? yieldPredictionContent : null}
          {yieldTab === "models" ? <YieldModelsSection items={yieldModels ?? []} canManageArtifact={canManageYieldArtifact} onChanged={() => { void ry(); void rcr(); }} /> : null}
          {yieldTab === "templates" ? productionTemplatesContent : null}
        </div>
      )}
    </div>
  );
}

function CategoriesSection({ items, onChanged }: { items: CropCategory[]; onChanged: () => void }) {
  const { toast } = useToast();
  const [open, setOpen] = useState(false); const [editing, setEditing] = useState<CropCategory | null>(null);
  const [name, setName] = useState(""); const [slug, setSlug] = useState(""); const [description, setDescription] = useState("");
  const [saving, setSaving] = useState(false); const [err, setErr] = useState<string | null>(null); const [busy, setBusy] = useState<number | null>(null);
  const [q, setQ] = useState("");
  const filtered = useMemo(() => { const s=q.trim().toLowerCase(); return !s ? items : items.filter((c)=>[c.name,c.slug,c.description].filter(Boolean).some((v)=>String(v).toLowerCase().includes(s))); }, [items,q]);
  const openCreate = () => { setEditing(null); setName(""); setSlug(""); setDescription(""); setErr(null); setOpen(true); };
  const openEdit = (c: CropCategory) => { setEditing(c); setName(c.name); setSlug(c.slug ?? ""); setDescription(c.description ?? ""); setErr(null); setOpen(true); };
  async function save() {
    if (!name.trim()) { setErr("Name is required."); return; }
    setSaving(true); setErr(null);
    try {
      const payload = { name: name.trim(), slug: slug.trim() || undefined, description: description.trim() || null };
      if (editing) { await updateCropCategory(editing.id, payload); toast({ title: "Category updated", variant: "success" }); }
      else { await createCropCategory(payload); toast({ title: "Category created", variant: "success" }); }
      setOpen(false); onChanged();
    } catch (e) { setErr(getErrorMessage(e)); } finally { setSaving(false); }
  }
  async function remove(item: CropCategory) {
    if (!window.confirm(`Delete category "${item.name}"?`)) return;
    setBusy(item.id);
    try { await deleteCropCategory(item.id); toast({ title: "Category deleted", variant: "success" }); onChanged(); }
    catch (e) { toast({ title: "Could not delete category", description: getErrorMessage(e), variant: "error" }); }
    finally { setBusy(null); }
  }
  return <Card>
    <CardHeader><div><CardTitle>Crop categories</CardTitle><p className="mt-1 text-sm text-stone-500">Group crops by category.</p></div><Button size="sm" onClick={openCreate}><Plus size={14}/> Add category</Button></CardHeader>
    <CardContent className="space-y-3">
      <Field label="Search"><Input value={q} onChange={(e)=>setQ(e.target.value)} placeholder="Search categories..." /></Field>
      {filtered.length === 0 ? <EmptyState icon={<Leaf size={22}/>} title="No categories" description="Add or adjust filters." /> : filtered.map((c) => (
        <div key={c.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-stone-200 p-3.5">
          <div><p className="font-semibold text-stone-900">{c.name}</p><p className="text-xs text-stone-500">{c.slug || "—"}{c.description ? ` · ${c.description}` : ""}</p></div>
          <div className="flex gap-2"><Button size="sm" variant="outline" onClick={() => openEdit(c)}><Pencil size={14}/> Edit</Button><Button size="sm" variant="ghost" className="text-red-600 hover:bg-red-50" loading={busy===c.id} onClick={() => remove(c)}><Trash size={14}/></Button></div>
        </div>
      ))}
    </CardContent>
    <Modal open={open} onClose={() => setOpen(false)} title={editing ? "Edit category" : "Add category"} footer={<><Button variant="outline" onClick={() => setOpen(false)} disabled={saving}>Cancel</Button><Button onClick={save} loading={saving}>{editing ? "Save" : "Create"}</Button></>}>
      <div className="space-y-4">{err ? <Alert tone="error">{err}</Alert> : null}
        <Field label="Name" required><Input value={name} onChange={(e)=>setName(e.target.value)} /></Field>
        <Field label="Slug"><Input value={slug} onChange={(e)=>setSlug(e.target.value)} /></Field>
        <Field label="Description"><Input value={description} onChange={(e)=>setDescription(e.target.value)} /></Field>
      </div>
    </Modal>
  </Card>;
}

function VarietiesSection({ items, onChanged }: { items: CropVariety[]; onChanged: () => void }) {
  const { toast } = useToast();
  const [open, setOpen] = useState(false); const [editing, setEditing] = useState<CropVariety | null>(null);
  const [name, setName] = useState(""); const [type, setType] = useState(""); const [code, setCode] = useState(""); const [description, setDescription] = useState("");
  const [saving, setSaving] = useState(false); const [err, setErr] = useState<string | null>(null); const [busy, setBusy] = useState<number | null>(null);
  const [q, setQ] = useState(""); const [typeFilter, setTypeFilter] = useState("");
  const types = useMemo(() => Array.from(new Set(items.map((i)=>i.type).filter(Boolean) as string[])).sort(), [items]);
  const filtered = useMemo(() => {
    const s=q.trim().toLowerCase();
    return items.filter((v) => (!typeFilter || v.type===typeFilter) && (!s || [v.name,v.type,v.code,v.description].filter(Boolean).some((x)=>String(x).toLowerCase().includes(s))));
  }, [items,q,typeFilter]);
  const openCreate = () => { setEditing(null); setName(""); setType(""); setCode(""); setDescription(""); setErr(null); setOpen(true); };
  const openEdit = (v: CropVariety) => { setEditing(v); setName(v.name); setType(v.type ?? ""); setCode(v.code ?? ""); setDescription(v.description ?? ""); setErr(null); setOpen(true); };
  async function save() {
    if (!name.trim()) { setErr("Name is required."); return; }
    setSaving(true); setErr(null);
    try {
      const payload = { name: name.trim(), type: type.trim() || null, code: code.trim() || null, description: description.trim() || null };
      if (editing) { await updateCropVariety(editing.id, payload); toast({ title: "Variety updated", variant: "success" }); }
      else { await createCropVariety(payload); toast({ title: "Variety created", variant: "success" }); }
      setOpen(false); onChanged();
    } catch (e) { setErr(getErrorMessage(e)); } finally { setSaving(false); }
  }
  async function remove(item: CropVariety) {
    if (!window.confirm(`Delete variety "${item.name}"?`)) return;
    setBusy(item.id);
    try { await deleteCropVariety(item.id); toast({ title: "Variety deleted", variant: "success" }); onChanged(); }
    catch (e) { toast({ title: "Could not delete variety", description: getErrorMessage(e), variant: "error" }); }
    finally { setBusy(null); }
  }
  return <Card>
    <CardHeader><div><CardTitle>Crop varieties</CardTitle><p className="mt-1 text-sm text-stone-500">Variety name and type. Example: name &quot;Carabao Mango&quot;, type &quot;Mango&quot;.</p></div><Button size="sm" onClick={openCreate}><Plus size={14}/> Add variety</Button></CardHeader>
    <CardContent className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Search"><Input value={q} onChange={(e)=>setQ(e.target.value)} placeholder="Search name/code/type..." /></Field>
        <Field label="Type filter"><Select value={typeFilter} onChange={(e)=>setTypeFilter(e.target.value)}><option value="">All types</option>{types.map((t)=><option key={t} value={t}>{t}</option>)}</Select></Field>
      </div>
      {filtered.length === 0 ? <EmptyState icon={<Leaf size={22}/>} title="No varieties" description="Add or adjust filters." /> : filtered.map((v) => (
        <div key={v.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-stone-200 p-3.5">
          <div><p className="font-semibold text-stone-900">{v.name}</p><p className="text-xs text-stone-500">{v.type ? `Type: ${v.type}` : "No type"}{v.code ? ` · ${v.code}` : ""}{typeof v.crops_count === "number" ? ` · ${v.crops_count} crop(s)` : ""}</p>{v.description ? <p className="text-xs text-stone-400">{v.description}</p> : null}</div>
          <div className="flex gap-2"><Button size="sm" variant="outline" onClick={() => openEdit(v)}><Pencil size={14}/> Edit</Button><Button size="sm" variant="ghost" className="text-red-600 hover:bg-red-50" loading={busy===v.id} onClick={() => remove(v)}><Trash size={14}/></Button></div>
        </div>
      ))}
    </CardContent>
    <Modal open={open} onClose={() => setOpen(false)} title={editing ? "Edit variety" : "Add variety"} footer={<><Button variant="outline" onClick={() => setOpen(false)} disabled={saving}>Cancel</Button><Button onClick={save} loading={saving}>{editing ? "Save" : "Create"}</Button></>}>
      <div className="space-y-4">{err ? <Alert tone="error">{err}</Alert> : null}
        <Field label="Variety name" required><Input value={name} onChange={(e)=>setName(e.target.value)} placeholder="Carabao Mango" /></Field>
        <Field label="Type" hint='Crop type/group, e.g. "Mango".'><Input value={type} onChange={(e)=>setType(e.target.value)} placeholder="Mango" /></Field>
        <Field label="Code"><Input value={code} onChange={(e)=>setCode(e.target.value)} placeholder="MNG-CARABAO" /></Field>
        <Field label="Description"><Input value={description} onChange={(e)=>setDescription(e.target.value)} /></Field>
      </div>
    </Modal>
  </Card>;
}

function cropDisplayName(c: Crop) {
  return c.variety?.name || c.crop_name || `Crop #${c.id}`;
}

function CropsSection({ items, categories, varieties, yieldModels, onChanged }: { items: Crop[]; categories: CropCategory[]; varieties: CropVariety[]; yieldModels: YieldCalculationModel[]; onChanged: () => void }) {
  const { toast } = useToast();
  const [open, setOpen] = useState(false); const [editing, setEditing] = useState<Crop | null>(null);
  const [q, setQ] = useState(""); const [catFilter, setCatFilter] = useState(""); const [varFilter, setVarFilter] = useState(""); const [activeFilter, setActiveFilter] = useState("");
  const emptyForm = { crop_variety_id: "", crop_category_id: "", calculation_model_id: "", scientific_name: "", local_name: "", harvest_model: "periodic", description: "", is_active: "1" };
  const emptyAg = { days_to_maturity: "", years_to_first_bearing: "", productive_lifespan_years: "", row_spacing_m: "", plant_spacing_m: "", plants_per_hectare: "", min_yield_kg_per_plant_year: "", max_yield_kg_per_plant_year: "", min_yield_kg_per_ha: "", max_yield_kg_per_ha: "", min_temp_c: "", max_temp_c: "", min_rainfall_mm: "", max_rainfall_mm: "", soil_ph_min: "", soil_ph_max: "", sunlight: "", water_requirement: "", soil_types: "", planting_months: "", harvest_months: "", propagation_methods: "", notes: "" };
  const [form, setForm] = useState(emptyForm);
  const [ag, setAg] = useState(emptyAg);
  const [saving, setSaving] = useState(false); const [err, setErr] = useState<string | null>(null); const [busy, setBusy] = useState<number | null>(null);
  const filtered = useMemo(() => {
    const s=q.trim().toLowerCase();
    return items.filter((c) => {
      if (catFilter && String(c.crop_category_id ?? "") !== catFilter) return false;
      if (varFilter && String(c.crop_variety_id ?? "") !== varFilter) return false;
      if (activeFilter === "1" && c.is_active === false) return false;
      if (activeFilter === "0" && c.is_active !== false) return false;
      if (!s) return true;
      return [cropDisplayName(c), c.scientific_name, c.local_name, c.category_name, c.variety?.name, c.variety?.type].filter(Boolean).some((v)=>String(v).toLowerCase().includes(s));
    });
  }, [items,q,catFilter,varFilter,activeFilter]);
  const toAgForm = (p?: CropAgronomyProfile | null) => ({
    days_to_maturity: String(p?.days_to_maturity ?? ""), years_to_first_bearing: String(p?.years_to_first_bearing ?? ""), productive_lifespan_years: String(p?.productive_lifespan_years ?? ""),
    row_spacing_m: String(p?.row_spacing_m ?? ""), plant_spacing_m: String(p?.plant_spacing_m ?? ""), plants_per_hectare: String(p?.plants_per_hectare ?? ""),
    min_yield_kg_per_plant_year: String(p?.min_yield_kg_per_plant_year ?? ""), max_yield_kg_per_plant_year: String(p?.max_yield_kg_per_plant_year ?? ""),
    min_yield_kg_per_ha: String(p?.min_yield_kg_per_ha ?? ""), max_yield_kg_per_ha: String(p?.max_yield_kg_per_ha ?? ""),
    min_temp_c: String(p?.min_temp_c ?? ""), max_temp_c: String(p?.max_temp_c ?? ""), min_rainfall_mm: String(p?.min_rainfall_mm ?? ""), max_rainfall_mm: String(p?.max_rainfall_mm ?? ""),
    soil_ph_min: String(p?.soil_ph_min ?? ""), soil_ph_max: String(p?.soil_ph_max ?? ""), sunlight: p?.sunlight ?? "", water_requirement: p?.water_requirement ?? "",
    soil_types: Array.isArray(p?.soil_types) ? p.soil_types.join(", ") : (p?.soil_types ?? ""),
    planting_months: Array.isArray(p?.planting_months) ? p.planting_months.join(", ") : (p?.planting_months ?? ""),
    harvest_months: Array.isArray(p?.harvest_months) ? p.harvest_months.join(", ") : (p?.harvest_months ?? ""),
    propagation_methods: Array.isArray(p?.propagation_methods) ? p.propagation_methods.join(", ") : (p?.propagation_methods ?? ""),
    notes: p?.notes ?? "",
  });
  const openCreate = () => { setEditing(null); setForm(emptyForm); setAg(emptyAg); setErr(null); setOpen(true); };
  const openEdit = (c: Crop) => { setEditing(c); setForm({ crop_variety_id: c.crop_variety_id ? String(c.crop_variety_id) : "", crop_category_id: c.crop_category_id ? String(c.crop_category_id) : "", calculation_model_id: c.calculation_model_id ? String(c.calculation_model_id) : "", scientific_name: c.scientific_name ?? "", local_name: c.local_name ?? "", harvest_model: c.harvest_model ?? "periodic", description: c.description ?? "", is_active: c.is_active === false ? "0" : "1" }); setAg(toAgForm(c.agronomy_profile ?? c.agronomyProfile)); setErr(null); setOpen(true); };
  const num = (v: string) => { const t = String(v ?? "").trim(); return t === "" ? null : Number(t); };
  const strArr = (v: string) => { const arr = String(v ?? "").split(",").map((s)=>s.trim()).filter(Boolean); return arr.length ? arr : null; };
  const numArr = (v: string) => { const arr = String(v ?? "").split(",").map((s)=>Number(s.trim())).filter((n)=>Number.isFinite(n)); return arr.length ? arr : null; };
  async function save() {
    const selectedVariety = varieties.find((v)=>String(v.id)===form.crop_variety_id);
    if (!selectedVariety && !editing) { setErr("Select a crop variety. The variety name/type identifies the crop."); return; }
    setSaving(true); setErr(null);
    try {
      const agronomy_profile = {
        days_to_maturity: num(ag.days_to_maturity), years_to_first_bearing: num(ag.years_to_first_bearing), productive_lifespan_years: num(ag.productive_lifespan_years),
        row_spacing_m: num(ag.row_spacing_m), plant_spacing_m: num(ag.plant_spacing_m), plants_per_hectare: num(ag.plants_per_hectare),
        min_yield_kg_per_plant_year: num(ag.min_yield_kg_per_plant_year), max_yield_kg_per_plant_year: num(ag.max_yield_kg_per_plant_year),
        min_yield_kg_per_ha: num(ag.min_yield_kg_per_ha), max_yield_kg_per_ha: num(ag.max_yield_kg_per_ha),
        min_temp_c: num(ag.min_temp_c), max_temp_c: num(ag.max_temp_c), min_rainfall_mm: num(ag.min_rainfall_mm), max_rainfall_mm: num(ag.max_rainfall_mm),
        soil_ph_min: num(ag.soil_ph_min), soil_ph_max: num(ag.soil_ph_max), sunlight: ag.sunlight.trim() || null, water_requirement: ag.water_requirement.trim() || null,
        soil_types: strArr(ag.soil_types), planting_months: numArr(ag.planting_months), harvest_months: numArr(ag.harvest_months), propagation_methods: strArr(ag.propagation_methods),
        notes: ag.notes.trim() || null,
      };
      const payload = {
        crop_name: selectedVariety?.name ?? null,
        crop_variety_id: form.crop_variety_id ? Number(form.crop_variety_id) : null,
        crop_category_id: form.crop_category_id ? Number(form.crop_category_id) : null,
        calculation_model_id: form.calculation_model_id ? Number(form.calculation_model_id) : null,
        scientific_name: form.scientific_name.trim() || null,
        local_name: form.local_name.trim() || null,
        harvest_model: form.harvest_model as HarvestModel,
        description: form.description.trim() || null,
        is_active: form.is_active === "1",
        agronomy_profile,
      };
      if (editing) { await updateCrop(editing.id, payload); toast({ title: "Crop updated", variant: "success" }); }
      else { await createCrop(payload); toast({ title: "Crop created", variant: "success" }); }
      setOpen(false); onChanged();
    } catch (e) { setErr(getErrorMessage(e)); } finally { setSaving(false); }
  }
  async function remove(item: Crop) {
    if (!window.confirm(`Delete crop "${cropDisplayName(item)}"?`)) return;
    setBusy(item.id);
    try { await deleteCrop(item.id); toast({ title: "Crop deleted", variant: "success" }); onChanged(); }
    catch (e) { toast({ title: "Could not delete crop", description: getErrorMessage(e), variant: "error" }); }
    finally { setBusy(null); }
  }
  const setAgF = (k: string, v: string) => setAg((p)=>({...p,[k]:v}));
  const editingProfile = editing?.agronomy_profile ?? editing?.agronomyProfile ?? null;
  const referenceSummary = editingProfile?.yield_reference_summary ?? null;
  const referenceRows = referenceSummary
    ? ([
        ["per_plant_cycle", "Per plant / cycle"],
        ["per_plant", "Per plant"],
        ["per_plant_year", "Per plant / year"],
        ["per_hectare", "Per hectare"],
      ] as const).flatMap(([key, label]) => {
        const range = referenceSummary[key];
        return range ? [{ key, label, range }] : [];
      })
    : [];
  const fmtReference = (value: number | undefined) => Number(value ?? 0).toLocaleString(undefined, { maximumFractionDigits: 3 });
  return <Card>
    <CardHeader><div><CardTitle>Crops</CardTitle><p className="mt-1 text-sm text-stone-500">Crops are identified by variety. Select a variety (e.g. Carabao Mango, type Mango).</p></div><Button size="sm" onClick={openCreate}><Plus size={14}/> Add crop</Button></CardHeader>
    <CardContent className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Field label="Search"><Input value={q} onChange={(e)=>setQ(e.target.value)} placeholder="Search..." /></Field>
        <Field label="Category"><Select value={catFilter} onChange={(e)=>setCatFilter(e.target.value)}><option value="">All categories</option>{categories.map((c)=><option key={c.id} value={c.id}>{c.name}</option>)}</Select></Field>
        <Field label="Variety"><Select value={varFilter} onChange={(e)=>setVarFilter(e.target.value)}><option value="">All varieties</option>{varieties.map((v)=><option key={v.id} value={v.id}>{v.name}{v.type ? ` (${v.type})` : ""}</option>)}</Select></Field>
        <Field label="Active"><Select value={activeFilter} onChange={(e)=>setActiveFilter(e.target.value)}><option value="">All</option><option value="1">Active</option><option value="0">Inactive</option></Select></Field>
      </div>
      {filtered.length === 0 ? <EmptyState icon={<Leaf size={22}/>} title="No crops found" description="Add or adjust filters." /> : filtered.map((c) => (
        <div key={c.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-stone-200 p-3.5">
          <div className="min-w-0">
            <p className="font-semibold text-stone-900">{cropDisplayName(c)} {c.is_active === false ? <Badge tone="stone">Inactive</Badge> : null}</p>
            <p className="text-xs text-stone-500">{c.variety?.type ? `Type: ${c.variety.type}` : "No type"}{c.category_name ? ` · ${c.category_name}` : ""}{c.scientific_name ? ` · ${c.scientific_name}` : ""}</p>
            <p className="text-[11px] text-stone-400">Harvest: {c.harvest_model || "periodic"}{c.agronomy_profile || c.agronomyProfile ? " · Agronomy set" : ""}</p>
          </div>
          <div className="flex gap-2"><Button size="sm" variant="outline" onClick={() => openEdit(c)}><Pencil size={14}/> Edit</Button><Button size="sm" variant="ghost" className="text-red-600 hover:bg-red-50" loading={busy===c.id} onClick={() => remove(c)}><Trash size={14}/></Button></div>
        </div>
      ))}
    </CardContent>
    <Modal open={open} onClose={() => setOpen(false)} title={editing ? "Edit crop" : "Add crop"} footer={<><Button variant="outline" onClick={() => setOpen(false)} disabled={saving}>Cancel</Button><Button onClick={save} loading={saving}>{editing ? "Save" : "Create"}</Button></>}>
      <div className="space-y-4">{err ? <Alert tone="error">{err}</Alert> : null}
        <Field label="Crop variety" required hint="Variety name identifies the crop (e.g. Carabao Mango). Add varieties in the Varieties tab.">
          <Select value={form.crop_variety_id} onChange={(e)=>setForm({...form, crop_variety_id:e.target.value})}><option value="">Select variety</option>{varieties.map((v)=><option key={v.id} value={v.id}>{v.name}{v.type ? ` — ${v.type}` : ""}</option>)}</Select>
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Category"><Select value={form.crop_category_id} onChange={(e)=>setForm({...form, crop_category_id:e.target.value})}><option value="">No category</option>{categories.map((c)=><option key={c.id} value={c.id}>{c.name}</option>)}</Select></Field>
          <Field label="Active"><Select value={form.is_active} onChange={(e)=>setForm({...form, is_active:e.target.value})}><option value="1">Active</option><option value="0">Inactive</option></Select></Field>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Scientific name"><Input value={form.scientific_name} onChange={(e)=>setForm({...form, scientific_name:e.target.value})} /></Field>
          <Field label="Local name"><Input value={form.local_name} onChange={(e)=>setForm({...form, local_name:e.target.value})} /></Field>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Harvest model"><Select value={form.harvest_model} onChange={(e)=>setForm({...form, harvest_model:e.target.value})}><option value="periodic">Periodic</option><option value="one-time">One-time</option></Select></Field>
          <Field label="Yield calculation model" hint="Used by yield prediction."><Select value={form.calculation_model_id} onChange={(e)=>setForm({...form, calculation_model_id:e.target.value})}><option value="">Default model</option>{yieldModels.map((m)=><option key={m.id} value={m.id}>{m.name} ({m.code})</option>)}</Select></Field>
        </div>
        <Field label="Description"><Input value={form.description} onChange={(e)=>setForm({...form, description:e.target.value})} /></Field>

        <div className="border-t border-stone-200 pt-4">
          <p className="text-sm font-semibold text-stone-900">Agronomy profile</p>
          <p className="text-xs text-stone-500 mb-3">Optional defaults used for planning/yield prediction. Validated harvest references sync into this profile and take priority; the min/max yield fields below are fallback ranges.</p>
          <div className="grid gap-3 sm:grid-cols-3">
            <Field label="Days to maturity"><Input type="number" value={ag.days_to_maturity} onChange={(e)=>setAgF("days_to_maturity",e.target.value)} /></Field>
            <Field label="Years to first bearing"><Input type="number" step="0.01" value={ag.years_to_first_bearing} onChange={(e)=>setAgF("years_to_first_bearing",e.target.value)} /></Field>
            <Field label="Productive lifespan (years)"><Input type="number" value={ag.productive_lifespan_years} onChange={(e)=>setAgF("productive_lifespan_years",e.target.value)} /></Field>
          </div>
          <div className="grid gap-3 sm:grid-cols-3 mt-3">
            <Field label="Row spacing (m)"><Input type="number" step="0.01" value={ag.row_spacing_m} onChange={(e)=>setAgF("row_spacing_m",e.target.value)} /></Field>
            <Field label="Plant spacing (m)"><Input type="number" step="0.01" value={ag.plant_spacing_m} onChange={(e)=>setAgF("plant_spacing_m",e.target.value)} /></Field>
            <Field label="Plants / hectare"><Input type="number" value={ag.plants_per_hectare} onChange={(e)=>setAgF("plants_per_hectare",e.target.value)} /></Field>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 mt-3">
            <Field label="Min yield / plant / year (kg)"><Input type="number" step="0.001" value={ag.min_yield_kg_per_plant_year} onChange={(e)=>setAgF("min_yield_kg_per_plant_year",e.target.value)} /></Field>
            <Field label="Max yield / plant / year (kg)"><Input type="number" step="0.001" value={ag.max_yield_kg_per_plant_year} onChange={(e)=>setAgF("max_yield_kg_per_plant_year",e.target.value)} /></Field>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 mt-3">
            <Field label="Min yield / ha (kg)"><Input type="number" step="0.001" value={ag.min_yield_kg_per_ha} onChange={(e)=>setAgF("min_yield_kg_per_ha",e.target.value)} /></Field>
            <Field label="Max yield / ha (kg)"><Input type="number" step="0.001" value={ag.max_yield_kg_per_ha} onChange={(e)=>setAgF("max_yield_kg_per_ha",e.target.value)} /></Field>
          </div>
          <div className="mt-3 rounded-xl border border-stone-200 bg-stone-50 p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-semibold text-stone-700">Yield references used by prediction</p>
              <Badge tone={referenceRows.length ? "emerald" : "stone"}>{referenceRows.length ? "Synced" : "Fallback"}</Badge>
            </div>
            {referenceRows.length ? (
              <div className="mt-2 grid gap-2 sm:grid-cols-2">
                {referenceRows.map(({ key, label, range }) => (
                  <div key={key} className="rounded-lg border border-stone-200 bg-white px-3 py-2">
                    <p className="text-[11px] font-medium text-stone-500">{label}</p>
                    <p className="text-sm font-semibold text-stone-900">
                      {fmtReference(range.min_yield)} – {fmtReference(range.max_yield)}{" "}
                      <span className="text-xs font-normal text-stone-500">{range.unit}</span>
                    </p>
                    <p className="text-[11px] text-stone-500">
                      Average {fmtReference(range.avg_yield)} · {range.reference_count} validated reference{range.reference_count === 1 ? "" : "s"}
                    </p>
                  </div>
                ))}
              </div>
            ) : (
              <p className="mt-1 text-xs text-stone-500">
                No validated harvest references are synced yet. Prediction falls back to the min/max values above.
              </p>
            )}
            <p className="mt-2 text-[11px] text-stone-400">
              Validate harvest yield references to update these values automatically.
            </p>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 mt-3">
            <Field label="Temp min/max (°C)"><div className="grid grid-cols-2 gap-2"><Input type="number" step="0.01" placeholder="Min" value={ag.min_temp_c} onChange={(e)=>setAgF("min_temp_c",e.target.value)} /><Input type="number" step="0.01" placeholder="Max" value={ag.max_temp_c} onChange={(e)=>setAgF("max_temp_c",e.target.value)} /></div></Field>
            <Field label="Rainfall min/max (mm)"><div className="grid grid-cols-2 gap-2"><Input type="number" placeholder="Min" value={ag.min_rainfall_mm} onChange={(e)=>setAgF("min_rainfall_mm",e.target.value)} /><Input type="number" placeholder="Max" value={ag.max_rainfall_mm} onChange={(e)=>setAgF("max_rainfall_mm",e.target.value)} /></div></Field>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 mt-3">
            <Field label="Soil pH min/max"><div className="grid grid-cols-2 gap-2"><Input type="number" step="0.01" placeholder="Min" value={ag.soil_ph_min} onChange={(e)=>setAgF("soil_ph_min",e.target.value)} /><Input type="number" step="0.01" placeholder="Max" value={ag.soil_ph_max} onChange={(e)=>setAgF("soil_ph_max",e.target.value)} /></div></Field>
            <Field label="Sunlight / Water"><div className="grid grid-cols-2 gap-2"><Input placeholder="Sunlight" value={ag.sunlight} onChange={(e)=>setAgF("sunlight",e.target.value)} /><Input placeholder="Water req." value={ag.water_requirement} onChange={(e)=>setAgF("water_requirement",e.target.value)} /></div></Field>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 mt-3">
            <Field label="Soil types" hint="Comma-separated"><Input value={ag.soil_types} onChange={(e)=>setAgF("soil_types",e.target.value)} placeholder="loam, sandy loam" /></Field>
            <Field label="Propagation methods" hint="Comma-separated"><Input value={ag.propagation_methods} onChange={(e)=>setAgF("propagation_methods",e.target.value)} placeholder="grafting, seed" /></Field>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 mt-3">
            <Field label="Planting months" hint="Comma-separated 1-12"><Input value={ag.planting_months} onChange={(e)=>setAgF("planting_months",e.target.value)} placeholder="5, 6, 7" /></Field>
            <Field label="Harvest months" hint="Comma-separated 1-12"><Input value={ag.harvest_months} onChange={(e)=>setAgF("harvest_months",e.target.value)} placeholder="3, 4, 5" /></Field>
          </div>
          <Field label="Agronomy notes" className="mt-3"><Input value={ag.notes} onChange={(e)=>setAgF("notes",e.target.value)} /></Field>
        </div>
      </div>
    </Modal>
  </Card>;
}

function YieldModelsSection({
  items,
  canManageArtifact,
  onChanged,
}: {
  items: YieldCalculationModel[];
  canManageArtifact: boolean;
  onChanged: () => void;
}) {
  const { toast } = useToast();
  const artifactInputRef = useRef<HTMLInputElement>(null);
  const formulaInputRef = useRef<HTMLTextAreaElement>(null);
  const [open, setOpen] = useState(false); const [editing, setEditing] = useState<YieldCalculationModel | null>(null);
  const [code, setCode] = useState(""); const [name, setName] = useState(""); const [description, setDescription] = useState("");
  const [requiredInputs, setRequiredInputs] = useState<string[]>([]); const [formula, setFormula] = useState("");
  const [saving, setSaving] = useState(false); const [err, setErr] = useState<string | null>(null); const [busy, setBusy] = useState<number | null>(null);
  const [importingArtifact, setImportingArtifact] = useState(false);
  const [q, setQ] = useState("");
  const filtered = useMemo(() => {
    const s = q.trim().toLowerCase();
    return !s ? items : items.filter((m) => [m.code, m.name, m.description, (m.required_inputs ?? []).join(" "), String(m.formula_config?.formula ?? "")].filter(Boolean).some((v) => String(v).toLowerCase().includes(s)));
  }, [items, q]);
  const requiredInputLabels = new Map<string, string>(
    yieldModelInputGroups.flatMap((group) => group.options.map(({ value, label }) => [value, label] as const)),
  );
  requiredInputLabels.set("canopy_factor", "Canopy factor (derived)");
  const selectedRequiredInputs = requiredInputs.map((value) => ({
    value,
    label: requiredInputLabels.get(value) ?? value,
  }));
  const updateFormula = (nextFormula: string) => {
    setFormula(nextFormula);
    setRequiredInputs(nextFormula.trim()
      ? getRequiredInputsFromFormula(nextFormula)
      : editing?.required_inputs ?? []);
  };
  const insertFormulaToken = (token: string, start?: number, end?: number) => {
    const textarea = formulaInputRef.current;
    const insertionStart = start ?? textarea?.selectionStart ?? formula.length;
    const insertionEnd = end ?? textarea?.selectionEnd ?? insertionStart;
    const nextFormula = `${formula.slice(0, insertionStart)}${token}${formula.slice(insertionEnd)}`;
    updateFormula(nextFormula);
    if (textarea) {
      const cursor = insertionStart + token.length;
      window.requestAnimationFrame(() => {
        textarea.focus();
        textarea.setSelectionRange(cursor, cursor);
      });
    }
  };
  const startFormulaTokenDrag = (event: React.DragEvent<HTMLButtonElement>, token: string) => {
    event.dataTransfer.setData("text/plain", token);
    event.dataTransfer.effectAllowed = "copy";
  };
  const addFormulaLine = () => {
    const lines = formula.split(/[\r\n;]+/).map((line) => line.trim()).filter(Boolean);
    if (lines.length === 0) {
      insertFormulaToken("prediction = ");
      return;
    }
    if (lines.length >= 20) {
      setErr("Formula can contain at most 20 lines.");
      return;
    }

    if (!lines.every((line) => /^[A-Za-z_][A-Za-z0-9_]*\s*=/.test(line))) {
      if (lines.length > 1) {
        setErr("Each formula line must be an assignment, such as n = expected * canopy.");
        return;
      }
      lines[0] = `result = ${lines[0]}`;
    }

    const names = new Set(lines.map((line) => line.match(/^([A-Za-z_][A-Za-z0-9_]*)\s*=/)?.[1]).filter(Boolean));
    let name = "prediction";
    let suffix = 2;
    while (names.has(name)) name = `step_${suffix++}`;

    const nextFormula = `${lines.join("\n")}\n${name} = `;
    if (nextFormula.length > 512) {
      setErr("Formula cannot exceed 512 characters.");
      return;
    }
    updateFormula(nextFormula);
    const cursor = nextFormula.length;
    window.requestAnimationFrame(() => {
      const textarea = formulaInputRef.current;
      textarea?.focus();
      textarea?.setSelectionRange(cursor, cursor);
    });
  };
  const openCreate = () => { setEditing(null); setCode(""); setName(""); setDescription(""); setRequiredInputs([]); setFormula(""); setErr(null); setOpen(true); };
  const openEdit = (m: YieldCalculationModel) => {
    setEditing(m); setCode(m.code ?? ""); setName(m.name ?? ""); setDescription(m.description ?? "");
    const modelFormula = String(m.formula_config?.formula ?? "");
    setRequiredInputs(modelFormula.trim() ? getRequiredInputsFromFormula(modelFormula) : [...new Set(m.required_inputs ?? [])]);
    setFormula(modelFormula); setErr(null); setOpen(true);
  };
  async function save() {
    if (!code.trim() || !name.trim()) { setErr("Code and name are required."); return; }
    setSaving(true); setErr(null);
    try {
      const config: Record<string, unknown> = { ...(editing?.formula_config ?? {}) };
      if (formula.trim()) config.formula = formula.trim(); else delete config.formula;
      const payload = {
        code: code.trim(), name: name.trim(), description: description.trim() || null,
        required_inputs: requiredInputs.length ? requiredInputs : null,
        formula_config: Object.keys(config).length ? config : null,
      };
      if (editing) { await updateYieldCalculationModel(editing.id, payload); toast({ title: "Yield model updated", variant: "success" }); }
      else { await createYieldCalculationModel(payload); toast({ title: "Yield model created", variant: "success" }); }
      setOpen(false); onChanged();
    } catch (e) { setErr(getErrorMessage(e)); } finally { setSaving(false); }
  }
  async function remove(item: YieldCalculationModel) {
    if (!window.confirm(`Delete yield model "${item.name}"?`)) return;
    setBusy(item.id);
    try { await deleteYieldCalculationModel(item.id); toast({ title: "Yield model deleted", variant: "success" }); onChanged(); }
    catch (e) { toast({ title: "Could not delete yield model", description: getErrorMessage(e), variant: "error" }); }
    finally { setBusy(null); }
  }
  function downloadArtifact() {
    const artifact = {
      format: "crop-direct-yield-models",
      version: 1,
      exported_at: new Date().toISOString(),
      models: items.map(({ code, name, description, required_inputs, formula_config }) => ({
        code,
        name,
        description: description ?? null,
        required_inputs: required_inputs ?? [],
        formula_config: formula_config ?? {},
      })),
    };
    const blob = new Blob([JSON.stringify(artifact, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "crop-direct-yield-model-artifact.json";
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 0);
  }
  async function importArtifact(file: File) {
    setImportingArtifact(true);
    try {
      const result = await importYieldCalculationModelArtifact(file);
      toast({
        title: "Yield model artifact imported",
        description: `${result.created} created, ${result.updated} updated.`,
        variant: "success",
      });
      onChanged();
    } catch (reason: unknown) {
      toast({ title: "Could not import model artifact", description: getErrorMessage(reason), variant: "error" });
    } finally {
      setImportingArtifact(false);
      if (artifactInputRef.current) artifactInputRef.current.value = "";
    }
  }
  return <Card>
    <CardHeader>
      <div>
        <CardTitle>Yield calculation models</CardTitle>
        <p className="mt-1 text-sm text-stone-500">Manage stored model settings and required inputs used by yield prediction.</p>
      </div>
      <div className="flex flex-wrap gap-2">
        {canManageArtifact ? (
          <>
            <Button size="sm" variant="outline" onClick={downloadArtifact} disabled={items.length === 0}>Download JSON</Button>
            <Button size="sm" variant="outline" loading={importingArtifact} onClick={() => artifactInputRef.current?.click()}>Import JSON</Button>
          </>
        ) : null}
        <Button size="sm" onClick={openCreate}><Plus size={14}/> Add model</Button>
      </div>
    </CardHeader>
    <CardContent className="space-y-3">
      {canManageArtifact ? (
        <>
          <input
            ref={artifactInputRef}
            type="file"
            accept=".json,application/json"
            className="hidden"
            onChange={(event) => {
              const file = event.target.files?.[0];
              if (file) void importArtifact(file);
            }}
          />
          <Alert tone="info">
            Artifacts update model settings by code. Saved formulas are evaluated during predictions, including multi-line formulas with intermediate assignments.
          </Alert>
        </>
      ) : null}
      <Field label="Search"><Input value={q} onChange={(e)=>setQ(e.target.value)} placeholder="Search code, name, inputs..." /></Field>
      {filtered.length === 0 ? <EmptyState icon={<Leaf size={22}/>} title="No yield models" description="Add a model or adjust filters." /> : filtered.map((m) => (
        <div key={m.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-stone-200 p-3.5">
          <div className="min-w-0">
            <p className="font-semibold text-stone-900">{m.name} <Badge tone="stone">{m.code}</Badge></p>
            {m.description ? <p className="text-xs text-stone-500">{m.description}</p> : null}
            {m.required_inputs?.length ? <p className="text-xs text-stone-500">Inputs: {m.required_inputs.join(", ")}</p> : null}
            {m.formula_config?.formula ? <p className="text-[11px] text-stone-400">Formula: {String(m.formula_config.formula)}</p> : null}
            {typeof m.crops_count === "number" ? <p className="text-[11px] text-stone-400">{m.crops_count} crop(s) using this model</p> : null}
          </div>
          <div className="flex gap-2"><Button size="sm" variant="outline" onClick={() => openEdit(m)}><Pencil size={14}/> Edit</Button><Button size="sm" variant="ghost" className="text-red-600 hover:bg-red-50" loading={busy===m.id} onClick={() => remove(m)}><Trash size={14}/></Button></div>
        </div>
      ))}
    </CardContent>
    <Modal open={open} onClose={() => setOpen(false)} title={editing ? "Edit yield model" : "Add yield model"} footer={<><Button variant="outline" onClick={() => setOpen(false)} disabled={saving}>Cancel</Button><Button onClick={save} loading={saving}>{editing ? "Save" : "Create"}</Button></>}>
      <div className="space-y-4">{err ? <Alert tone="error">{err}</Alert> : null}
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Code" required hint="Unique identifier, e.g. TREE_AGE_CANOPY."><Input value={code} onChange={(e)=>setCode(e.target.value)} placeholder="TREE_AGE_CANOPY" /></Field>
          <Field label="Name" required><Input value={name} onChange={(e)=>setName(e.target.value)} placeholder="Fruit & Cash Trees (Age + Canopy)" /></Field>
        </div>
        <Field label="Description"><Textarea value={description} onChange={(e)=>setDescription(e.target.value)} placeholder="How this model estimates yield." /></Field>
        <Field label="Required inputs" hint="These fields are detected automatically from the variables used in the formula.">
          <div className={`min-h-16 rounded-xl border p-3 ${selectedRequiredInputs.length ? "border-emerald-300 bg-emerald-50" : "border-stone-200 bg-stone-50"}`}>
            {selectedRequiredInputs.length ? (
              <div className="flex flex-wrap gap-2">
                {selectedRequiredInputs.map(({ value, label }) => (
                  <span key={value} className="rounded-lg border border-emerald-300 bg-emerald-100 px-2.5 py-1.5 text-xs font-medium text-emerald-900">
                    {label}
                  </span>
                ))}
              </div>
            ) : (
              <p className="py-2 text-center text-sm text-stone-500">Drag formula variables into the formula to list required inputs here.</p>
            )}
          </div>
        </Field>
        <Field label="Formula" hint="Build one formula or multiple assignment lines. Each line can use earlier variables; the last line returns the prediction.">
          <div className="space-y-3">
            <div className="space-y-2">
              <p className="text-xs font-medium text-stone-600">Variables</p>
              <div className="flex flex-wrap gap-2">
                {yieldFormulaVariables.map(({ value, label }) => (
                  <button
                    key={value}
                    type="button"
                    draggable
                    title="Drag or click to add to the formula"
                    className="cursor-grab rounded-lg border border-stone-200 bg-white px-2.5 py-1.5 text-xs font-medium text-stone-700 shadow-sm hover:border-brand-400 active:cursor-grabbing"
                    onClick={() => insertFormulaToken(value)}
                    onDragStart={(event) => startFormulaTokenDrag(event, value)}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
            <div className="space-y-2">
              <p className="text-xs font-medium text-stone-600">Operators and assignment</p>
              <div className="flex flex-wrap gap-2">
                {yieldFormulaOperators.map(({ value, label }) => (
                  <button
                    key={`${label}-${value}`}
                    type="button"
                    draggable
                    title="Drag or click to add to the formula"
                    className="cursor-grab rounded-lg border border-stone-200 bg-white px-3 py-1.5 text-sm font-semibold text-stone-700 shadow-sm hover:border-brand-400 active:cursor-grabbing"
                    onClick={() => insertFormulaToken(value)}
                    onDragStart={(event) => startFormulaTokenDrag(event, value)}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
            <div className="flex items-center justify-between gap-3">
              <p className="text-xs text-stone-500">Example: n = expected * canopy, then prediction = weather * management + n.</p>
              <button
                type="button"
                className="shrink-0 rounded-lg border border-stone-200 px-2.5 py-1.5 text-xs font-medium text-stone-700 hover:border-brand-400"
                onClick={addFormulaLine}
              >
                Add formula line
              </button>
            </div>
            <Textarea
              ref={formulaInputRef}
              value={formula}
              maxLength={512}
              onChange={(event) => updateFormula(event.target.value)}
              onDragOver={(event) => event.preventDefault()}
              onDrop={(event) => {
                event.preventDefault();
                const token = event.dataTransfer.getData("text/plain");
                if (yieldFormulaTokens.has(token)) {
                  insertFormulaToken(token, event.currentTarget.selectionStart, event.currentTarget.selectionEnd);
                }
              }}
              placeholder={"n = expected * canopy\nprediction = weather * management + n"}
            />
            <p className="text-xs text-stone-500">Supports +, -, *, /, ^, parentheses, and intermediate assignments. Leave blank to use the built-in formula.</p>
          </div>
        </Field>
      </div>
    </Modal>
  </Card>;
}
