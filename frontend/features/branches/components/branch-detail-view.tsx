"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { useAuth } from "@/shared/providers/auth-provider";
import { useToast } from "@/shared/providers/toast-provider";
import { useAsync } from "@/shared/hooks/use-async";
import {
  getBranch,
  createCrop,
  listCropCategories,
  listCrops,
  listCycles,
} from "@/shared/api/resources";
import { getErrorMessage } from "@/shared/api/client";
import type {
  Branch,
  Crop,
  CropCategory,
  CropType,
  Cycle,
  HarvestModel,
} from "@/shared/types";
import {
  CROP_TYPE_LABELS,
  CROP_TYPES,
  HARVEST_MODELS,
  HARVEST_MODEL_LABELS,
} from "@/shared/constants";
import {
  cycleCropNamesLabel,
  cycleCropQuantities,
  cycleCropSummary,
  cycleStatusLabel,
  cycleStatusTone,
} from "@/shared/lib/cycles";
import { dateLabel, displayName, titleCase } from "@/shared/lib/format";
import { PageHeader } from "@/shared/ui/page-header";
import { StatCard } from "@/shared/ui/stat-card";
import { Card, CardContent, CardHeader, CardTitle } from "@/shared/ui/card";
import { Badge } from "@/shared/ui/badge";
import { Button } from "@/shared/ui/button";
import { Field, Input, Select } from "@/shared/ui/input";
import { Modal } from "@/shared/ui/modal";
import { Alert } from "@/shared/ui/alert";
import { PageLoading } from "@/shared/ui/spinner";
import { TBody, TD, TH, THead, TR, TableWrap } from "@/shared/ui/table";
import { CycleFormModal } from "@/shared/ui/cycle-form-modal";
import {
  ArrowLeft,
  Building,
  Calendar,
  Leaf,
  MapPin,
  Plus,
  RefreshCw,
  Sprout,
  Users,
} from "@/shared/ui/icons";

interface BranchDetailData {
  branch: Branch;
  cycles: Cycle[];
  crops: Crop[];
  cropCategories: CropCategory[];
}

export function BranchDetailView({ branchId }: { branchId: number }) {
  const { user, isAdmin, isManager } = useAuth();
  const { toast } = useToast();
  const { data, setData, loading, error, refetch } =
    useAsync<BranchDetailData | null>(async () => {
      if (!user) return null;
      if (!Number.isInteger(branchId) || branchId < 1) {
        throw new Error("Invalid branch ID.");
      }

      const branch = await getBranch(branchId);
      const [cycles, crops, cropCategories] = await Promise.all([
        branch.manager_id
          ? listCycles({ farmer_id: branch.manager_id })
          : Promise.resolve([]),
        listCrops(),
        listCropCategories(),
      ]);

      return { branch, cycles, crops, cropCategories };
    }, [branchId, user?.id, user?.role, user?.active_role]);

  const cyclesByCropId = useMemo(() => {
    const counts = new Map<number, number>();
    for (const cycle of data?.cycles ?? []) {
      for (const { cropId } of cycleCropQuantities(cycle)) {
        if (cropId) counts.set(cropId, (counts.get(cropId) ?? 0) + 1);
      }
    }
    return counts;
  }, [data?.cycles]);

  const [cropOpen, setCropOpen] = useState(false);
  const [cycleOpen, setCycleOpen] = useState(false);

  function handleCropSaved(crop: Crop) {
    setData((current) =>
      current
        ? {
            ...current,
            crops: [
              ...current.crops.filter((item) => item.id !== crop.id),
              crop,
            ].sort((a, b) => (a.crop_name ?? "").localeCompare(b.crop_name ?? "")),
          }
        : current,
    );
    setCropOpen(false);
    toast({
      title: `${crop.crop_name} added`,
      description: "The crop is available for future production cycles.",
      variant: "success",
    });
  }

  function handleCycleSaved(cycle: Cycle) {
    setData((current) =>
      current
        ? {
            ...current,
            cycles: [
              ...current.cycles.filter((item) => item.id !== cycle.id),
              cycle,
            ],
          }
        : current,
    );
    setCycleOpen(false);
    toast({
      title: "Cycle created",
      description: `${cycleCropNamesLabel(cycle)} is ready for production tracking.`,
      variant: "success",
    });
  }

  if (!user) return null;
  const hasCurrentBranch = data?.branch.id === branchId;
  if (loading && !hasCurrentBranch)
    return <PageLoading label="Loading branch details…" />;
  if (error || !hasCurrentBranch) {
    return (
      <div className="space-y-4">
        <Link
          href="/branches"
          className="inline-flex items-center gap-1.5 text-sm font-semibold text-stone-500 transition hover:text-brand-700"
        >
          <ArrowLeft size={15} /> Back to branches
        </Link>
        <Alert tone="error" title="Could not load branch">
          {error ?? "The branch could not be found or you may not have access."}
        </Alert>
      </div>
    );
  }

  const { branch, cycles } = data;
  const owner = branch.owner;
  const manager = branch.manager;
  const canAddCycle =
    Boolean(branch.manager_id) &&
    (isAdmin || (isManager && user.id === branch.manager_id));

  return (
    <div className="space-y-6">
      <Link
        href="/branches"
        className="inline-flex items-center gap-1.5 text-sm font-semibold text-stone-500 transition hover:text-brand-700"
      >
        <ArrowLeft size={15} /> Back to branches
      </Link>

      <PageHeader
        eyebrow={`Branch #${branch.id}`}
        title={branch.name}
        description={branch.address || "No address recorded"}
        actions={
          <Button variant="outline" size="sm" onClick={refetch}>
            <RefreshCw size={14} /> Refresh
          </Button>
        }
      />

      <div className="grid gap-4 lg:grid-cols-2">
        <PersonCard
          title="Branch owner"
          name={owner ? displayName(owner) : `Owner #${branch.owner_id}`}
          subtitle={owner?.company_name}
          email={owner?.email}
          phone={owner?.phone}
          icon={<Building size={17} />}
        />
        <PersonCard
          title="Branch manager"
          name={manager ? displayName(manager) : "No manager assigned"}
          email={manager?.email}
          phone={manager?.phone}
          icon={<Users size={17} />}
        />
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <Link
          href="#crop-details"
          className="block rounded-2xl transition hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-600 focus-visible:ring-offset-2"
          aria-label="View crop details"
        >
          <StatCard
            label="Crops"
            value={String(data.crops.length)}
            hint="View crop details"
            icon={<Leaf size={17} />}
            tone="emerald"
          />
        </Link>
        <Link
          href="#cycle-list"
          className="block rounded-2xl transition hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-600 focus-visible:ring-offset-2"
          aria-label="View branch cycles"
        >
          <StatCard
            label="Cycles"
            value={String(cycles.length)}
            hint="View cycles"
            icon={<Calendar size={17} />}
            tone="blue"
          />
        </Link>
      </div>

      <Card id="crop-details" className="scroll-mt-24">
        <CardHeader>
          <div>
            <CardTitle>Crop details</CardTitle>
            <p className="mt-1 text-sm text-stone-500">
              Crop catalogue details for this branch’s production planning.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Badge tone="stone">{data.crops.length} crops</Badge>
            <Button size="sm" onClick={() => setCropOpen(true)}>
              <Plus size={14} /> Add crop
            </Button>
          </div>
        </CardHeader>
        <CardContent className="px-0 pb-0 pt-3">
          {data.crops.length === 0 ? (
            <p className="px-5 pb-5 text-sm text-stone-500 sm:px-6">
              No crops have been added to the catalogue yet.
            </p>
          ) : (
            <TableWrap>
              <THead>
                <TR>
                  <TH>Crop</TH>
                  <TH>Category</TH>
                  <TH>Scientific name</TH>
                  <TH>Type</TH>
                  <TH>Harvest model</TH>
                  <TH className="text-right">Cycles</TH>
                </TR>
              </THead>
              <TBody>
                {data.crops.map((crop) => (
                  <TR key={crop.id}>
                    <TD className="font-semibold text-stone-900">
                      {crop.crop_name}
                    </TD>
                    <TD>{crop.category_name ?? crop.category?.name ?? "—"}</TD>
                    <TD>{crop.scientific_name ?? "—"}</TD>
                    <TD>
                      <Badge tone="stone">
                        {cropTypeLabel(crop.crop_type)}
                      </Badge>
                    </TD>
                    <TD>
                      <Badge tone="emerald">
                        {harvestModelLabel(crop.harvest_model)}
                      </Badge>
                    </TD>
                    <TD className="text-right font-semibold text-stone-900">
                      {cyclesByCropId.get(crop.id) ?? 0}
                    </TD>
                  </TR>
                ))}
              </TBody>
            </TableWrap>
          )}
        </CardContent>
      </Card>

      <section id="cycle-list" className="space-y-3 scroll-mt-24">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold text-stone-900">Cycles</h2>
            <p className="mt-1 text-sm text-stone-500">
              Production cycles managed by this branch’s manager.
            </p>
          </div>
          {canAddCycle ? (
            <Button
              size="sm"
              onClick={() => setCycleOpen(true)}
              disabled={data.crops.length === 0}
              title={
                data.crops.length === 0
                  ? "Add a crop before creating a cycle."
                  : undefined
              }
            >
              <Plus size={14} /> Add cycle
            </Button>
          ) : null}
        </div>
        {cycles.length === 0 ? (
          <Card>
            <CardContent>
              <p className="text-sm text-stone-500">
                {manager
                  ? "No cycles are recorded for this branch manager yet."
                  : "This branch has no assigned manager, so there are no cycles to show."}
              </p>
            </CardContent>
          </Card>
        ) : (
          <div className="grid gap-4 lg:grid-cols-2">
            {cycles.map((cycle) => (
              <Link
                key={cycle.id}
                href={`/cycles/${cycle.id}?branch_id=${branch.id}`}
                className="block rounded-2xl outline-none transition hover:-translate-y-0.5 focus-visible:ring-2 focus-visible:ring-brand-600 focus-visible:ring-offset-2"
                aria-label={`View ${cycleCropNamesLabel(cycle)} cycle ${cycle.id}`}
              >
                <Card className="h-full transition hover:border-brand-300 hover:shadow-md">
                  <CardHeader>
                    <div className="min-w-0">
                      <CardTitle className="truncate">
                        {cycleCropNamesLabel(cycle)} · Cycle #{cycle.id}
                      </CardTitle>
                      <p className="mt-1 text-sm text-stone-500">
                        {cycleCropSummary(cycle)}
                      </p>
                    </div>
                    <Badge tone={cycleStatusTone(cycle.status)} dot>
                      {cycleStatusLabel(cycle.status)}
                    </Badge>
                  </CardHeader>
                  <CardContent className="flex items-center gap-1.5 text-xs text-stone-500">
                    <Calendar size={13} />
                    {dateLabel(cycle.starting_date ?? cycle.date_from)} –{" "}
                    {dateLabel(cycle.end_date ?? cycle.date_to)}
                  </CardContent>
                </Card>
              </Link>
            ))}
          </div>
        )}
      </section>

      <CropFormModal
        open={cropOpen}
        onClose={() => setCropOpen(false)}
        categories={data.cropCategories}
        onSaved={handleCropSaved}
      />
      {canAddCycle && branch.manager_id ? (
        <CycleFormModal
          open={cycleOpen}
          onClose={() => setCycleOpen(false)}
          crops={data.crops}
          initialCropId={null}
          managerId={branch.manager_id}
          onSaved={handleCycleSaved}
        />
      ) : null}
    </div>
  );
}

function cropTypeLabel(value: Crop["crop_type"]): string {
  if (!value) return "—";
  return CROP_TYPE_LABELS[value as CropType] ?? titleCase(value);
}

function harvestModelLabel(value: Crop["harvest_model"]): string {
  if (!value) return "—";
  return HARVEST_MODEL_LABELS[value as HarvestModel] ?? titleCase(value);
}

function CropFormModal({
  open,
  onClose,
  categories,
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  categories: CropCategory[];
  onSaved: (crop: Crop) => void;
}) {
  const [name, setName] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [scientificName, setScientificName] = useState("");
  const [cropType, setCropType] = useState<CropType>("other");
  const [harvestModel, setHarvestModel] =
    useState<HarvestModel>("periodic_harvest");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setName("");
    setCategoryId("");
    setScientificName("");
    setCropType("other");
    setHarvestModel("periodic_harvest");
    setError(null);
  }, [open]);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const cropName = name.trim();
    if (!cropName) return;
    setSaving(true);
    setError(null);
    try {
      onSaved(
        await createCrop({
          crop_name: cropName,
          crop_category_id: categoryId ? Number(categoryId) : null,
          scientific_name: scientificName.trim() || null,
          crop_type: cropType,
          harvest_model: harvestModel,
        }),
      );
    } catch (reason: unknown) {
      setError(getErrorMessage(reason));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Add crop"
      description="Add a crop type to the catalogue for use in production cycles."
      footer={
        <>
          <Button variant="outline" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button
            type="submit"
            form="branch-crop-form"
            loading={saving}
            disabled={!name.trim()}
          >
            Add crop
          </Button>
        </>
      }
    >
      <form id="branch-crop-form" onSubmit={handleSubmit} className="space-y-4">
        {error ? <Alert tone="error">{error}</Alert> : null}
        <Field
          label="Crop name"
          required
          hint="Use a name you’ll recognise, such as Mango Tree, Banana, or Cassava."
        >
          <Input
            required
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder="e.g. Banana"
          />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field
            label="Category"
            hint="Optional — group similar produce together."
          >
            <Select
              value={categoryId}
              onChange={(event) => setCategoryId(event.target.value)}
            >
              <option value="">No category</option>
              {categories.map((category) => (
                <option key={category.id} value={category.id}>
                  {category.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field
            label="Scientific name"
            hint="Optional — e.g. Mangifera indica."
          >
            <Input
              value={scientificName}
              onChange={(event) => setScientificName(event.target.value)}
              placeholder="e.g. Musa acuminata"
            />
          </Field>
          <Field label="Crop type" required>
            <Select
              value={cropType}
              onChange={(event) => setCropType(event.target.value as CropType)}
            >
              {CROP_TYPES.map((type) => (
                <option key={type.value} value={type.value}>
                  {type.label}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Harvest model" required>
            <Select
              value={harvestModel}
              onChange={(event) =>
                setHarvestModel(event.target.value as HarvestModel)
              }
            >
              {HARVEST_MODELS.map((model) => (
                <option key={model.value} value={model.value}>
                  {model.label}
                </option>
              ))}
            </Select>
          </Field>
        </div>
      </form>
    </Modal>
  );
}

function PersonCard({
  title,
  name,
  subtitle,
  email,
  phone,
  icon,
}: {
  title: string;
  name: string;
  subtitle?: string | null;
  email?: string;
  phone?: string | null;
  icon: React.ReactNode;
}) {
  return (
    <Card>
      <CardHeader>
        <div>
          <p className="text-[10px] font-semibold uppercase tracking-wider text-stone-400">
            {title}
          </p>
          <CardTitle className="mt-1 flex items-center gap-2">
            <span className="text-brand-700">{icon}</span>
            {name}
          </CardTitle>
          {subtitle ? (
            <p className="mt-1 text-sm text-stone-500">{subtitle}</p>
          ) : null}
        </div>
      </CardHeader>
      <CardContent className="space-y-1 text-sm text-stone-600">
        {email ? <p>{email}</p> : null}
        {phone ? <p>{phone}</p> : null}
        {!email && !phone ? (
          <p className="text-stone-400">No contact details recorded.</p>
        ) : null}
      </CardContent>
    </Card>
  );
}
