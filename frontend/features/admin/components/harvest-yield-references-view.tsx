"use client";

import { useEffect, useRef, useState } from "react";
import { useAuth } from "@/shared/providers/auth-provider";
import { useToast } from "@/shared/providers/toast-provider";
import { useAsync } from "@/shared/hooks/use-async";
import { getErrorMessage } from "@/shared/api/client";
import { createHarvestYieldReference, deleteHarvestYieldReference, getYieldForecastSettings, importHarvestYieldReferencesCsv, listCrops, listHarvestYieldReferences, updateHarvestYieldReference, updateYieldForecastSettings, validateHarvestYieldReference } from "@/shared/api/resources";
import type { HarvestYieldReference, YieldForecastSettings } from "@/shared/types";
import { num, plainNumber } from "@/shared/lib/format";
import { PageHeader } from "@/shared/ui/page-header";
import { Card, CardContent, CardHeader, CardTitle } from "@/shared/ui/card";
import { Badge } from "@/shared/ui/badge";
import { Button } from "@/shared/ui/button";
import { Field, Input, Select, Textarea } from "@/shared/ui/input";
import { Alert } from "@/shared/ui/alert";
import { PageLoading } from "@/shared/ui/spinner";
import { EmptyState } from "@/shared/ui/empty-state";
import { Modal } from "@/shared/ui/modal";
import { CheckCircle, Leaf, Pencil, Plus, RefreshCw, Trash } from "@/shared/ui/icons";

const empty = { crop_id: "", crop_name: "", variety_name: "", region: "", season: "", min_yield: "", max_yield: "", avg_yield: "", yield_unit: "kg/ha", source: "", notes: "" };
const YIELD_CSV_COLUMNS = [
  "id",
  "crop_id",
  "crop_variety_id",
  "crop_name",
  "variety_name",
  "region",
  "season",
  "min_yield",
  "max_yield",
  "avg_yield",
  "yield_unit",
  "source",
  "is_validated",
  "notes",
] as const;

function csvCell(value: unknown): string {
  return `"${String(value ?? "").replace(/"/g, '""')}"`;
}

function yieldReferencesCsv(references: HarvestYieldReference[]): string {
  const rows = references.map((reference) => [
    reference.id,
    reference.crop_id,
    reference.crop_variety_id,
    reference.crop_name,
    reference.variety_name,
    reference.region,
    reference.season,
    reference.min_yield,
    reference.max_yield,
    reference.avg_yield,
    reference.yield_unit,
    reference.source,
    reference.is_validated,
    reference.notes,
  ]);
  return `\uFEFF${[
    YIELD_CSV_COLUMNS.join(","),
    ...rows.map((row) => row.map(csvCell).join(",")),
  ].join("\r\n")}`;
}

function YieldForecastControls({
  canManage,
  onImportCsv,
  onExportCsv,
  importing,
}: {
  canManage: boolean;
  onImportCsv: () => void;
  onExportCsv: () => void;
  importing: boolean;
}) {
  const { toast } = useToast();
  const {
    data: settings,
    error,
    loading,
    refetch,
    setData,
  } = useAsync(getYieldForecastSettings, []);
  const [minimumRecords, setMinimumRecords] = useState("3");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (settings) setMinimumRecords(String(settings.minimum_trend_records));
  }, [settings]);

  async function save(next: YieldForecastSettings) {
    setSaving(true);
    try {
      const saved = await updateYieldForecastSettings(next);
      setData(saved);
      toast({ title: "Forecast settings saved", variant: "success" });
    } catch (reason: unknown) {
      toast({
        title: "Could not save forecast settings",
        description: getErrorMessage(reason),
        variant: "error",
      });
    } finally {
      setSaving(false);
    }
  }

  return (
    <Card>
      <CardHeader>
        <div>
          <CardTitle>Yield prediction controls</CardTitle>
          <p className="mt-1 text-sm text-stone-500">
            Enable the forecast and tune when it uses a yield trend.
          </p>
        </div>
        {settings ? (
          <Badge tone={settings.enabled ? "emerald" : "stone"} dot>
            {settings.enabled ? "Enabled" : "Disabled"}
          </Badge>
        ) : null}
      </CardHeader>
      <CardContent className="space-y-4">
        {error ? (
          <Alert tone="error" title="Could not load forecast settings">
            <div className="space-y-2">
              <p>{error}</p>
              <Button variant="outline" size="sm" onClick={refetch}>
                <RefreshCw size={14} /> Retry
              </Button>
            </div>
          </Alert>
        ) : null}
        {loading && !settings ? (
          <PageLoading label="Loading forecast settings..." />
        ) : settings ? (
          <>
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-stone-50 p-4">
              <p className="text-sm text-stone-600">
                {settings.enabled
                  ? "Managers can use the yield and profit forecast."
                  : "The forecast is hidden from managers. Existing cycle and break-even tools remain available."}
              </p>
              {canManage ? (
                <Button
                  variant="outline"
                  size="sm"
                  loading={saving}
                  onClick={() =>
                    save({
                      ...settings,
                      enabled: !settings.enabled,
                    })
                  }
                >
                  {settings.enabled ? "Disable forecast" : "Enable forecast"}
                </Button>
              ) : null}
            </div>

            <div className="flex flex-wrap items-end gap-3">
              <div className="w-full sm:max-w-xs">
                <Field
                  label="Completed harvest records before trend model"
                  hint="Choose 3–10. Below this count, the forecast uses an average or reference."
                >
                  <Input
                    type="number"
                    min="3"
                    max="10"
                    step="1"
                    value={minimumRecords}
                    disabled={!canManage || saving}
                    onChange={(event) => setMinimumRecords(event.target.value)}
                  />
                </Field>
              </div>
              {canManage ? (
                <Button
                  variant="outline"
                  size="sm"
                  loading={saving}
                  disabled={
                    Number(minimumRecords) < 3 ||
                    Number(minimumRecords) > 10 ||
                    !Number.isInteger(Number(minimumRecords))
                  }
                  onClick={() =>
                    save({
                      ...settings,
                      minimum_trend_records: Number(minimumRecords),
                    })
                  }
                >
                  Save model setting
                </Button>
              ) : null}
            </div>
            {!canManage ? (
              <p className="text-xs text-stone-500">Only an administrator can change these settings.</p>
            ) : null}
          </>
        ) : null}
        {canManage ? (
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-stone-200 pt-4">
            <div>
              <p className="text-sm font-medium text-stone-900">Yield learning data</p>
              <p className="mt-1 text-xs text-stone-500">
                Import or download the yield-reference dataset as CSV. Imported rows need validation;
                blank IDs add rows, existing IDs update them. This is data, not a model file.
              </p>
            </div>
            <div className="flex gap-2">
              <Button variant="outline" size="sm" onClick={onExportCsv}>
                Download CSV
              </Button>
              <Button size="sm" loading={importing} onClick={onImportCsv}>
                Import CSV
              </Button>
            </div>
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}

export function HarvestYieldReferencesView({ embedded = false }: { embedded?: boolean } = {}) {
  const { user, isStaff } = useAuth();
  const { toast } = useToast();
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<HarvestYieldReference | null>(null);
  const [form, setForm] = useState(empty);
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [importing, setImporting] = useState(false);
  const csvInputRef = useRef<HTMLInputElement>(null);

  const { data, loading, error, refetch, setData } = useAsync(() => listHarvestYieldReferences(), []);
  const { data: crops } = useAsync(() => listCrops(), []);
  const canManageForecast = (user?.active_role ?? user?.role) === "admin";

  if (!user) return null;
  if (!isStaff) return embedded ? <Alert tone="warning" title="Staff access required">Only administrators and assistants can manage yield prediction data.</Alert> : <div className="space-y-4"><PageHeader eyebrow="Administration" title="Yield Prediction" /><Alert tone="warning" title="Staff access required">Only administrators and assistants can manage yield prediction data.</Alert></div>;
  if (loading && !data) return <PageLoading label="Loading yield references..." />;

  function openCreate() { setEditing(null); setForm(empty); setOpen(true); }
  function openEdit(r: HarvestYieldReference) { setEditing(r); setForm({ crop_id: r.crop_id ? String(r.crop_id) : "", crop_name: r.crop_name ?? "", variety_name: r.variety_name ?? "", region: r.region ?? "", season: r.season ?? "", min_yield: r.min_yield != null ? String(r.min_yield) : "", max_yield: r.max_yield != null ? String(r.max_yield) : "", avg_yield: r.avg_yield != null ? String(r.avg_yield) : "", yield_unit: r.yield_unit ?? "kg/ha", source: r.source ?? "", notes: r.notes ?? "" }); setOpen(true); }

  async function save() {
    const cropName = form.crop_name.trim() || (crops ?? []).find((c) => String(c.id) === form.crop_id)?.crop_name || "";
    if (!cropName) { toast({ title: "Crop name required", variant: "error" }); return; }
    setSaving(true);
    try {
      const payload = { crop_id: form.crop_id ? Number(form.crop_id) : null, crop_name: cropName, variety_name: form.variety_name.trim() || null, region: form.region.trim() || null, season: form.season.trim() || null, min_yield: form.min_yield ? Number(form.min_yield) : null, max_yield: form.max_yield ? Number(form.max_yield) : null, avg_yield: form.avg_yield ? Number(form.avg_yield) : null, yield_unit: form.yield_unit.trim() || "kg/ha", source: form.source.trim() || null, notes: form.notes.trim() || null };
      const saved = editing ? await updateHarvestYieldReference(editing.id, payload) : await createHarvestYieldReference(payload);
      setData((prev) => { const list = prev ?? []; return editing ? list.map((x) => x.id === saved.id ? saved : x) : [saved, ...list]; });
      setOpen(false); toast({ title: editing ? "Reference updated" : "Reference created", variant: "success" });
    } catch (e) { toast({ title: "Could not save", description: getErrorMessage(e), variant: "error" }); }
    finally { setSaving(false); }
  }

  async function toggleValidate(r: HarvestYieldReference) {
    setBusyId(r.id);
    try { const saved = await validateHarvestYieldReference(r.id, { is_validated: !r.is_validated }); setData((prev) => (prev ?? []).map((x) => x.id === saved.id ? saved : x)); }
    catch (e) { toast({ title: "Could not validate", description: getErrorMessage(e), variant: "error" }); }
    finally { setBusyId(null); }
  }

  async function remove(id: number) {
    if (!window.confirm("Delete this reference?")) return;
    setBusyId(id);
    try { await deleteHarvestYieldReference(id); setData((prev) => (prev ?? []).filter((x) => x.id !== id)); toast({ title: "Deleted", variant: "success" }); }
    catch (e) { toast({ title: "Could not delete", description: getErrorMessage(e), variant: "error" }); }
    finally { setBusyId(null); }
  }

  async function importCsv(file: File) {
    setImporting(true);
    try {
      const result = await importHarvestYieldReferencesCsv(file);
      void refetch();
      toast({
        title: "Yield data imported",
        description: `${result.imported} added, ${result.updated} updated. Imported or changed rows require validation.`,
        variant: "success",
      });
    } catch (reason: unknown) {
      toast({ title: "Could not import CSV", description: getErrorMessage(reason), variant: "error" });
    } finally {
      setImporting(false);
      if (csvInputRef.current) csvInputRef.current.value = "";
    }
  }

  function downloadCsv() {
    const blob = new Blob([yieldReferencesCsv(data ?? [])], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "yield-reference-training-data.csv";
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 0);
  }

  const actions = <><Button variant="outline" size="sm" onClick={refetch}><RefreshCw size={14} /> Refresh</Button><Button size="sm" onClick={openCreate}><Plus size={14} /> Add reference</Button></>;

  return (
    <div className={embedded ? "space-y-4" : "space-y-6"}>
      {embedded ? (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-sm font-medium text-stone-900">Yield Prediction</p>
            <p className="text-xs text-stone-500">Validated harvest yield references by crop, variety, region, and season.</p>
          </div>
          <div className="flex gap-2">{actions}</div>
        </div>
      ) : (
        <PageHeader eyebrow="Administration" title="Yield Prediction" description="Validated harvest yield references by crop, variety, region, and season." actions={actions} />
      )}
      {error ? <Alert tone="error" title="Could not load">{error}</Alert> : null}
      <input
        ref={csvInputRef}
        type="file"
        accept=".csv,text/csv"
        className="hidden"
        onChange={(event) => {
          const file = event.target.files?.[0];
          if (file) void importCsv(file);
        }}
      />
      <YieldForecastControls
        canManage={canManageForecast}
        importing={importing}
        onImportCsv={() => csvInputRef.current?.click()}
        onExportCsv={downloadCsv}
      />
      <Alert tone="info" title="Feed yield prediction with validated data">
        Add a general (no region or season) yield reference using <strong>kg/tree</strong> or{" "}
        <strong>kg/plant</strong>, then validate it. Per-plant references are used when there is no
        completed farm history; actual recorded harvests take precedence. Region- or season-specific
        references stay in the catalog but are not auto-applied.
      </Alert>
      <Card><CardHeader><CardTitle>Yield references</CardTitle></CardHeader><CardContent className="space-y-3">
        {(data ?? []).length === 0 ? <EmptyState icon={<Leaf size={22} />} title="No yield references" description="Add a validated harvest yield reference." /> : (data ?? []).map((r) => (
          <div key={r.id} className="flex flex-wrap items-start justify-between gap-3 rounded-xl border border-stone-200 p-3.5">
            <div>
              <div className="flex flex-wrap items-center gap-2"><p className="font-semibold text-stone-900">{r.crop_name}{r.variety_name ? ` · ${r.variety_name}` : ""}</p><Badge tone={r.is_validated ? "emerald" : "amber"} dot>{r.is_validated ? "Validated" : "Unvalidated"}</Badge></div>
              <p className="text-xs text-stone-500">{r.region || "All regions"} · {r.season || "Any season"} · {r.min_yield != null || r.max_yield != null || r.avg_yield != null ? `${plainNumber(num(r.min_yield ?? 0), 0)}-${plainNumber(num(r.max_yield ?? 0), 0)} (avg ${plainNumber(num(r.avg_yield ?? 0), 0)}) ${r.yield_unit || "kg/ha"}` : "No yield values"}</p>
              {r.source ? <p className="text-xs text-stone-400">Source: {r.source}</p> : null}
            </div>
            <div className="flex gap-2">
              <Button size="sm" variant="outline" loading={busyId === r.id} onClick={() => toggleValidate(r)}><CheckCircle size={14} /> {r.is_validated ? "Unvalidate" : "Validate"}</Button>
              <Button size="sm" variant="outline" onClick={() => openEdit(r)}><Pencil size={14} /></Button>
              <Button size="sm" variant="ghost" className="text-red-600 hover:bg-red-50" loading={busyId === r.id} onClick={() => remove(r.id)}><Trash size={14} /></Button>
            </div>
          </div>
        ))}
      </CardContent></Card>

      <Modal open={open} onClose={() => !saving && setOpen(false)} title={editing ? "Edit yield reference" : "Add yield reference"}
        footer={<><Button variant="outline" onClick={() => setOpen(false)} disabled={saving}>Cancel</Button><Button onClick={save} loading={saving}>{editing ? "Save" : "Create"}</Button></>}>
        <div className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Crop"><Select value={form.crop_id} onChange={(e) => { const id = e.target.value; const c = (crops ?? []).find((x) => String(x.id) === id); setForm({ ...form, crop_id: id, crop_name: c?.crop_name ?? form.crop_name }); }}><option value="">Select crop</option>{(crops ?? []).map((c) => <option key={c.id} value={c.id}>{c.crop_name}</option>)}</Select></Field>
            <Field label="Crop name" required><Input value={form.crop_name} onChange={(e) => setForm({ ...form, crop_name: e.target.value })} /></Field>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Variety"><Input value={form.variety_name} onChange={(e) => setForm({ ...form, variety_name: e.target.value })} /></Field>
            <Field label="Region"><Input value={form.region} onChange={(e) => setForm({ ...form, region: e.target.value })} /></Field>
          </div>
          <div className="grid gap-4 sm:grid-cols-3">
            <Field label="Min yield"><Input type="number" step="0.01" value={form.min_yield} onChange={(e) => setForm({ ...form, min_yield: e.target.value })} /></Field>
            <Field label="Max yield"><Input type="number" step="0.01" value={form.max_yield} onChange={(e) => setForm({ ...form, max_yield: e.target.value })} /></Field>
            <Field label="Avg yield"><Input type="number" step="0.01" value={form.avg_yield} onChange={(e) => setForm({ ...form, avg_yield: e.target.value })} /></Field>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Unit" hint="Use kg/tree or kg/plant for the forecast; other units are stored as references only."><Input value={form.yield_unit} onChange={(e) => setForm({ ...form, yield_unit: e.target.value })} /></Field>
            <Field label="Season"><Input value={form.season} onChange={(e) => setForm({ ...form, season: e.target.value })} /></Field>
          </div>
          <Field label="Source"><Input value={form.source} onChange={(e) => setForm({ ...form, source: e.target.value })} /></Field>
          <Field label="Notes"><Textarea value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} rows={3} /></Field>
        </div>
      </Modal>
    </div>
  );
}
