"use client";

import { useState } from "react";
import { useAuth } from "@/shared/providers/auth-provider";
import { useToast } from "@/shared/providers/toast-provider";
import { useAsync } from "@/shared/hooks/use-async";
import { getErrorMessage } from "@/shared/api/client";
import { createProductionTemplate, deleteProductionTemplate, listCrops, listCropCategories, listProductionTemplates, updateProductionTemplate } from "@/shared/api/resources";
import type { Crop, ProductionTemplate } from "@/shared/types";
import { PageHeader } from "@/shared/ui/page-header";
import { Card, CardContent, CardHeader, CardTitle } from "@/shared/ui/card";
import { Badge } from "@/shared/ui/badge";
import { Button } from "@/shared/ui/button";
import { Field, Input, Select, Textarea } from "@/shared/ui/input";
import { Alert } from "@/shared/ui/alert";
import { PageLoading } from "@/shared/ui/spinner";
import { EmptyState } from "@/shared/ui/empty-state";
import { Modal } from "@/shared/ui/modal";
import { Leaf, Pencil, Plus, RefreshCw, Trash } from "@/shared/ui/icons";

const emptyForm = { name: "", description: "", crop_id: "", crop_category_id: "", estimated_duration_days: "", is_active: "true", stages: "[]" };

function cropLabel(crop: ProductionTemplate["crop"]): string {
  return crop?.variety?.name ?? crop?.crop_name ?? crop?.local_name ?? crop?.scientific_name ?? "Any crop";
}

function stageLabels(stages: ProductionTemplate["stages"]): string[] {
  return (stages ?? [])
    .map((stage) => stage.name)
    .filter((name): name is string => typeof name === "string");
}

function isStageArray(value: unknown): value is Array<Record<string, unknown>> {
  return Array.isArray(value)
    && value.every((stage) => stage !== null && typeof stage === "object" && !Array.isArray(stage));
}

export function ProductionTemplatesView({ embedded = false }: { embedded?: boolean } = {}) {
  const { user, isStaff } = useAuth();
  const { toast } = useToast();
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<ProductionTemplate | null>(null);
  const [form, setForm] = useState(emptyForm);
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState<number | null>(null);

  const { data, loading, error, refetch, setData } = useAsync(() => listProductionTemplates(), []);
  const { data: crops } = useAsync(() => listCrops(), []);
  const { data: categories } = useAsync(() => listCropCategories(), []);

  if (!user) return null;
  if (!isStaff) return embedded ? <Alert tone="warning" title="Staff access required">Only administrators and assistants can manage production templates.</Alert> : <div className="space-y-4"><PageHeader eyebrow="Administration" title="Production templates" /><Alert tone="warning" title="Staff access required">Only administrators and assistants can manage production templates.</Alert></div>;
  if (loading && !data) return <PageLoading label="Loading production templates..." />;

  function openCreate() { setEditing(null); setForm(emptyForm); setOpen(true); }
  function openEdit(t: ProductionTemplate) { setEditing(t); setForm({ name: t.name, description: t.description ?? "", crop_id: t.crop_id ? String(t.crop_id) : "", crop_category_id: t.crop_category_id ? String(t.crop_category_id) : "", estimated_duration_days: t.estimated_duration_days != null ? String(t.estimated_duration_days) : "", is_active: t.is_active === false ? "false" : "true", stages: JSON.stringify(t.stages ?? [], null, 2) }); setOpen(true); }

  async function save() {
    if (!form.name.trim()) return;
    setSaving(true);
    try {
      let parsedStages: unknown;
      try { parsedStages = JSON.parse(form.stages || "[]"); } catch { throw new Error("Stages must be valid JSON."); }
      if (!isStageArray(parsedStages)) throw new Error("Stages must be a JSON array of stage objects.");
      const payload = { name: form.name.trim(), description: form.description.trim() || null, crop_id: form.crop_id ? Number(form.crop_id) : null, crop_category_id: form.crop_category_id ? Number(form.crop_category_id) : null, estimated_duration_days: form.estimated_duration_days ? Number(form.estimated_duration_days) : null, is_active: form.is_active === "true", stages: parsedStages };
      const saved = editing ? await updateProductionTemplate(editing.id, payload) : await createProductionTemplate(payload);
      setData((prev) => { const list = prev ?? []; return editing ? list.map((x) => x.id === saved.id ? saved : x) : [saved, ...list]; });
      setOpen(false); toast({ title: editing ? "Template updated" : "Template created", variant: "success" });
    } catch (e) { toast({ title: "Could not save", description: getErrorMessage(e), variant: "error" }); }
    finally { setSaving(false); }
  }

  async function remove(id: number) {
    if (!window.confirm("Delete this template?")) return;
    setBusyId(id);
    try { await deleteProductionTemplate(id); setData((prev) => (prev ?? []).filter((x) => x.id !== id)); toast({ title: "Deleted", variant: "success" }); }
    catch (e) { toast({ title: "Could not delete", description: getErrorMessage(e), variant: "error" }); }
    finally { setBusyId(null); }
  }

  const actions = <><Button variant="outline" size="sm" onClick={refetch}><RefreshCw size={14} /> Refresh</Button><Button size="sm" onClick={openCreate}><Plus size={14} /> Add template</Button></>;

  return (
    <div className={embedded ? "space-y-4" : "space-y-6"}>
      {embedded ? (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-sm font-medium text-stone-900">Production templates</p>
            <p className="text-xs text-stone-500">Manage crop production templates and stage references.</p>
          </div>
          <div className="flex gap-2">{actions}</div>
        </div>
      ) : (
        <PageHeader eyebrow="Administration" title="Production templates" description="Manage crop production templates and stage references." actions={actions} />
      )}
      {error ? <Alert tone="error" title="Could not load">{error}</Alert> : null}
      <Card><CardHeader><CardTitle>Templates</CardTitle></CardHeader><CardContent className="space-y-3">
        {(data ?? []).length === 0 ? <EmptyState icon={<Leaf size={22} />} title="No templates" description="Create a production template." /> : (data ?? []).map((t) => (
          <div key={t.id} className="flex flex-wrap items-start justify-between gap-3 rounded-xl border border-stone-200 p-3.5">
            <div>
              <div className="flex flex-wrap items-center gap-2"><p className="font-semibold text-stone-900">{t.name}</p><Badge tone={t.is_active === false ? "stone" : "emerald"} dot>{t.is_active === false ? "Inactive" : "Active"}</Badge></div>
              <p className="text-xs text-stone-500">{cropLabel(t.crop)} · {t.category?.name ?? "Any category"} · {t.estimated_duration_days ?? "—"} days</p>
              {t.description ? <p className="mt-1 text-sm text-stone-600">{t.description}</p> : null}
              {stageLabels(t.stages).length > 0 ? <p className="mt-1 text-xs text-stone-500">Stages: {stageLabels(t.stages).join(" → ")}</p> : null}
            </div>
            <div className="flex gap-2"><Button size="sm" variant="outline" onClick={() => openEdit(t)}><Pencil size={14} /> Edit</Button><Button size="sm" variant="ghost" className="text-red-600 hover:bg-red-50" loading={busyId === t.id} onClick={() => remove(t.id)}><Trash size={14} /></Button></div>
          </div>
        ))}
      </CardContent></Card>

      <Modal open={open} onClose={() => !saving && setOpen(false)} title={editing ? "Edit template" : "Add template"}
        footer={<><Button variant="outline" onClick={() => setOpen(false)} disabled={saving}>Cancel</Button><Button onClick={save} loading={saving}>{editing ? "Save" : "Create"}</Button></>}>
        <div className="space-y-4">
          <Field label="Name" required><Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></Field>
          <Field label="Description"><Textarea value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} rows={3} /></Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Crop"><Select value={form.crop_id} onChange={(e) => setForm({ ...form, crop_id: e.target.value })}><option value="">Any</option>{(crops ?? []).map((c: Crop) => <option key={c.id} value={c.id}>{c.variety?.name ?? c.crop_name ?? c.local_name ?? c.scientific_name ?? "Unnamed crop"}</option>)}</Select></Field>
            <Field label="Category"><Select value={form.crop_category_id} onChange={(e) => setForm({ ...form, crop_category_id: e.target.value })}><option value="">Any</option>{(categories ?? []).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select></Field>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Estimated duration (days)"><Input type="number" min="0" value={form.estimated_duration_days} onChange={(e) => setForm({ ...form, estimated_duration_days: e.target.value })} /></Field>
            <Field label="Active"><Select value={form.is_active} onChange={(e) => setForm({ ...form, is_active: e.target.value })}><option value="true">Active</option><option value="false">Inactive</option></Select></Field>
          </div>
          <Field label="Stages (JSON)" hint="Array of stage objects, e.g. [{&quot;name&quot;:&quot;Land prep&quot;,&quot;days&quot;:10}]"><Textarea value={form.stages} onChange={(e) => setForm({ ...form, stages: e.target.value })} rows={6} /></Field>
        </div>
      </Modal>
    </div>
  );
}
