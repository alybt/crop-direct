"use client";

import { useMemo, useState } from "react";
import { useAuth } from "@/shared/providers/auth-provider";
import { useToast } from "@/shared/providers/toast-provider";
import { useAsync } from "@/shared/hooks/use-async";
import { getErrorMessage } from "@/shared/api/client";
import {
  createCrop, createCropCategory, createCropVariety,
  deleteCrop, deleteCropCategory, deleteCropVariety,
  listCropCategories, listCropVarieties, listCrops,
  updateCrop, updateCropCategory, updateCropVariety,
} from "@/shared/api/resources";
import type { Crop, CropCategory, CropVariety } from "@/shared/types";
import { PageHeader } from "@/shared/ui/page-header";
import { Card, CardContent, CardHeader, CardTitle } from "@/shared/ui/card";
import { Badge } from "@/shared/ui/badge";
import { Button } from "@/shared/ui/button";
import { Field, Input, Select } from "@/shared/ui/input";
import { Modal } from "@/shared/ui/modal";
import { Alert } from "@/shared/ui/alert";
import { PageLoading } from "@/shared/ui/spinner";
import { EmptyState } from "@/shared/ui/empty-state";
import { Tabs } from "@/shared/ui/tabs";
import { Leaf, Pencil, Plus, RefreshCw, Trash } from "@/shared/ui/icons";

type Tab = "crops" | "categories" | "varieties";

export function AdminCropsView() {
  const { user, isStaff } = useAuth();
  const [tab, setTab] = useState<Tab>("crops");
  const { data: categories, loading: lc, error: ec, refetch: rc } = useAsync(() => listCropCategories(), []);
  const { data: varieties, loading: lv, error: ev, refetch: rv } = useAsync(() => listCropVarieties(), []);
  const { data: crops, loading: lcr, error: ecr, refetch: rcr } = useAsync(() => listCrops(), []);

  if (!user) return null;
  if (!isStaff) return <div className="space-y-4"><PageHeader eyebrow="Administration" title="Crops & varieties" /><Alert tone="warning" title="Staff access required">Only administrators and assistants can manage crops.</Alert></div>;
  const loading = lc || lv || lcr;
  if (loading && !categories && !varieties && !crops) return <PageLoading label="Loading crop catalog..." />;
  const refetchAll = () => { void rc(); void rv(); void rcr(); };

  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Administration" title="Crops & varieties" description="Manage crop categories, varieties (with type), and crops."
        actions={<Button variant="outline" size="sm" onClick={refetchAll}><RefreshCw size={14} /> Refresh</Button>} />
      {ec || ev || ecr ? <Alert tone="error" title="Could not load crop data">{ec || ev || ecr}</Alert> : null}
      <Tabs value={tab} onChange={(v) => setTab(v as Tab)} items={[
        { value: "crops", label: "Crops", count: (crops ?? []).length },
        { value: "categories", label: "Categories", count: (categories ?? []).length },
        { value: "varieties", label: "Varieties", count: (varieties ?? []).length },
      ]} />
      {tab === "categories" ? <CategoriesSection items={categories ?? []} onChanged={() => { void rc(); void rcr(); }} /> : null}
      {tab === "varieties" ? <VarietiesSection items={varieties ?? []} onChanged={() => { void rv(); void rcr(); }} /> : null}
      {tab === "crops" ? <CropsSection items={crops ?? []} categories={categories ?? []} varieties={varieties ?? []} onChanged={() => { void rcr(); }} /> : null}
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
    <CardHeader><div><CardTitle>Crop varieties</CardTitle><p className="mt-1 text-sm text-stone-500">Variety name and type. Example: name "Carabao Mango", type "Mango".</p></div><Button size="sm" onClick={openCreate}><Plus size={14}/> Add variety</Button></CardHeader>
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

function CropsSection({ items, categories, varieties, onChanged }: { items: Crop[]; categories: CropCategory[]; varieties: CropVariety[]; onChanged: () => void }) {
  const { toast } = useToast();
  const [open, setOpen] = useState(false); const [editing, setEditing] = useState<Crop | null>(null);
  const [q, setQ] = useState(""); const [catFilter, setCatFilter] = useState(""); const [varFilter, setVarFilter] = useState(""); const [activeFilter, setActiveFilter] = useState("");
  const [form, setForm] = useState({ crop_variety_id: "", crop_category_id: "", scientific_name: "", local_name: "", harvest_model: "periodic", description: "", is_active: "1" });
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
  const openCreate = () => { setEditing(null); setForm({ crop_variety_id: "", crop_category_id: "", scientific_name: "", local_name: "", harvest_model: "periodic", description: "", is_active: "1" }); setErr(null); setOpen(true); };
  const openEdit = (c: Crop) => { setEditing(c); setForm({ crop_variety_id: c.crop_variety_id ? String(c.crop_variety_id) : "", crop_category_id: c.crop_category_id ? String(c.crop_category_id) : "", scientific_name: c.scientific_name ?? "", local_name: c.local_name ?? "", harvest_model: c.harvest_model ?? "periodic", description: c.description ?? "", is_active: c.is_active === false ? "0" : "1" }); setErr(null); setOpen(true); };
  async function save() {
    const selectedVariety = varieties.find((v)=>String(v.id)===form.crop_variety_id);
    if (!selectedVariety && !editing) { setErr("Select a crop variety. The variety name/type identifies the crop."); return; }
    setSaving(true); setErr(null);
    try {
      const payload = {
        crop_name: selectedVariety?.name ?? null,
        crop_variety_id: form.crop_variety_id ? Number(form.crop_variety_id) : null,
        crop_category_id: form.crop_category_id ? Number(form.crop_category_id) : null,
        scientific_name: form.scientific_name.trim() || null,
        local_name: form.local_name.trim() || null,
        harvest_model: form.harvest_model as any,
        description: form.description.trim() || null,
        is_active: form.is_active === "1",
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
            <p className="text-[11px] text-stone-400">Harvest: {c.harvest_model || "periodic"}</p>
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
        <Field label="Harvest model"><Select value={form.harvest_model} onChange={(e)=>setForm({...form, harvest_model:e.target.value})}><option value="periodic">Periodic</option><option value="one-time">One-time</option></Select></Field>
        <Field label="Description"><Input value={form.description} onChange={(e)=>setForm({...form, description:e.target.value})} /></Field>
      </div>
    </Modal>
  </Card>;
}
