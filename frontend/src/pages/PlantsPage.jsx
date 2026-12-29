import { useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Droplets, Pencil, Plus, Search, Sprout, Trash2 } from "lucide-react";
import { apiDelete, apiPatch, apiPost } from "../lib/api";
import { useApi } from "../lib/hooks";
import { GROWTH_STAGES, GROWTH_STAGE_LABELS, STATUS_LABELS, STATUS_TONES } from "../lib/labels";
import CareDialog from "../components/CareDialog";
import { fmtNumber } from "../lib/format";
import {
  Badge,
  Button,
  Card,
  Dialog,
  EmptyState,
  Field,
  InlineMessage,
  Input,
  Select,
  Skeleton,
  Textarea,
} from "../components/ui";

const EMPTY_FORM = { name: "", species: "", location: "", image_url: "", care_notes: "", growth_stage: "unknown" };

function PlantForm({ initial, speciesOptions, onSubmit, onCancel, busy, error }) {
  const [form, setForm] = useState(initial || EMPTY_FORM);
  const set = (key) => (event) => setForm((prev) => ({ ...prev, [key]: event.target.value }));
  return (
    <form
      className="space-y-3"
      onSubmit={(event) => {
        event.preventDefault();
        onSubmit(form);
      }}
    >
      <Field label="Plant name">
        <Input value={form.name} onChange={set("name")} required maxLength={120} placeholder="e.g. Monstera by the window" />
      </Field>
      <Field label="Species" hint="Species names from the reference list unlock configured sensor ranges.">
        <Input list="species-options" value={form.species} onChange={set("species")} placeholder="e.g. Monstera deliciosa" />
        <datalist id="species-options">
          {speciesOptions.map((name) => (
            <option key={name} value={name} />
          ))}
        </datalist>
      </Field>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Location">
          <Input value={form.location} onChange={set("location")} placeholder="e.g. Living room" />
        </Field>
        <Field label="Growth stage (self-reported)">
          <Select value={form.growth_stage} onChange={set("growth_stage")}>
            {GROWTH_STAGES.map((stage) => (
              <option key={stage.value} value={stage.value}>
                {stage.label}
              </option>
            ))}
          </Select>
        </Field>
      </div>
      <Field label="Image URL (optional)">
        <Input value={form.image_url} onChange={set("image_url")} placeholder="https://…" />
      </Field>
      <Field label="Care notes">
        <Textarea value={form.care_notes} onChange={set("care_notes")} placeholder="Watering habits, position, anything worth remembering" />
      </Field>
      {error ? <InlineMessage tone="error">{error}</InlineMessage> : null}
      <div className="flex justify-end gap-2 pt-1">
        <Button variant="outline" onClick={onCancel} disabled={busy}>
          Cancel
        </Button>
        <Button type="submit" disabled={busy}>
          {busy ? "Saving…" : "Save plant"}
        </Button>
      </div>
    </form>
  );
}

export default function PlantsPage() {
  const [searchParams] = useSearchParams();
  const [query, setQuery] = useState(searchParams.get("q") || "");
  const [statusFilter, setStatusFilter] = useState("all");
  const { data: plants, loading, error, reload } = useApi("/api/plants");
  const { data: species } = useApi("/api/species");

  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState(null);
  const [deleting, setDeleting] = useState(null);
  const [carePlant, setCarePlant] = useState(null);
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState(null);
  const [message, setMessage] = useState(null);

  const speciesNames = useMemo(() => (species || []).map((item) => item.species), [species]);
  const filtered = useMemo(() => {
    const list = plants || [];
    const needle = query.trim().toLowerCase();
    return list.filter((plant) => {
      const matchesQuery =
        !needle ||
        [plant.name, plant.species, plant.location]
          .filter(Boolean)
          .some((value) => String(value).toLowerCase().includes(needle));
      const matchesStatus = statusFilter === "all" || plant.health_status === statusFilter;
      return matchesQuery && matchesStatus;
    });
  }, [plants, query, statusFilter]);

  async function createPlant(form) {
    setBusy(true);
    setFormError(null);
    try {
      await apiPost("/api/plants", form);
      setCreating(false);
      setMessage("Plant added.");
      await reload();
    } catch (err) {
      setFormError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function updatePlant(form) {
    setBusy(true);
    setFormError(null);
    try {
      await apiPatch(`/api/plants/${editing.id}`, form);
      setEditing(null);
      setMessage("Plant updated.");
      await reload();
    } catch (err) {
      setFormError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function removePlant() {
    setBusy(true);
    try {
      await apiDelete(`/api/plants/${deleting.id}`);
      setDeleting(null);
      setMessage("Plant deleted.");
      await reload();
    } catch (err) {
      setMessage(err.message);
    } finally {
      setBusy(false);
    }
  }

  function handleLogged(result) {
    const achievements = (result.new_achievements || []).map((item) => item.name);
    setMessage(
      achievements.length
        ? `${result.message} New achievement${achievements.length === 1 ? "" : "s"}: ${achievements.join(", ")}.`
        : result.message
    );
    reload();
  }

  return (
    <div>
      <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-muted-foreground">Collection</p>
          <h1 className="font-heading text-3xl">My plants</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Add each plant with its species so readings are judged against the right ranges.
          </p>
        </div>
        <Button onClick={() => { setFormError(null); setCreating(true); }}>
          <Plus className="h-4 w-4" /> Add plant
        </Button>
      </div>

      {message ? <div className="mb-4"><InlineMessage tone="success">{message}</InlineMessage></div> : null}

      <div className="mb-4 flex flex-wrap gap-2">
        <div className="relative flex-1 sm:max-w-sm">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search name, species or location" className="pl-9" />
        </div>
        <Select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)} className="w-40" aria-label="Filter by health">
          <option value="all">All health states</option>
          <option value="healthy">Healthy</option>
          <option value="warning">Warning</option>
          <option value="critical">Critical</option>
          <option value="unknown">No data</option>
        </Select>
      </div>

      {loading && !plants ? (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          <Skeleton className="h-48" />
          <Skeleton className="h-48" />
          <Skeleton className="h-48" />
        </div>
      ) : error ? (
        <InlineMessage tone="error">{error}</InlineMessage>
      ) : filtered.length ? (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {filtered.map((plant) => (
            <Card key={plant.id} className="flex flex-col gap-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <Link to={`/plants/${plant.id}`} className="font-heading text-lg leading-tight hover:underline">
                    {plant.name}
                  </Link>
                  <p className="text-xs text-muted-foreground">
                    {plant.species || "Species not recorded"} · {GROWTH_STAGE_LABELS[plant.growth_stage] || "Not recorded"}
                    {plant.location ? ` · ${plant.location}` : ""}
                  </p>
                </div>
                <Badge tone={STATUS_TONES[plant.health_status] || "unknown"}>
                  {STATUS_LABELS[plant.health_status] || "No data"}
                </Badge>
              </div>
              <p className="text-xs text-muted-foreground">
                {plant.latest_reading
                  ? `Soil ${fmtNumber(plant.latest_reading.soil_moisture)} % · ${fmtNumber(plant.latest_reading.temperature)} °C · ${fmtNumber(plant.latest_reading.humidity)} % RH · ${fmtNumber(plant.latest_reading.light_intensity)} lx`
                  : "No reading yet"}
              </p>
              {plant.open_alerts > 0 ? (
                <p className="text-xs font-medium text-amber-700">{plant.open_alerts} open alert(s)</p>
              ) : null}
              <div className="mt-auto flex flex-wrap gap-2 pt-1">
                <Link
                  to={`/plants/${plant.id}`}
                  className="inline-flex h-8 items-center rounded-lg border border-input bg-card px-3 text-xs font-medium hover:bg-accent"
                >
                  View
                </Link>
                <Button size="sm" variant="subtle" onClick={() => setCarePlant(plant)}>
                  <Droplets className="h-3.5 w-3.5" /> Log care
                </Button>
                <Button size="sm" variant="ghost" onClick={() => { setFormError(null); setEditing(plant); }}>
                  <Pencil className="h-3.5 w-3.5" /> Edit
                </Button>
                <Button size="sm" variant="ghost" className="text-destructive" onClick={() => setDeleting(plant)}>
                  <Trash2 className="h-3.5 w-3.5" /> Delete
                </Button>
              </div>
            </Card>
          ))}
        </div>
      ) : (
        <EmptyState
          icon={Sprout}
          title={plants?.length ? "No plants match your filters" : "No plants yet"}
          description={plants?.length ? "Try a different search or health filter." : "Add your first plant to start tracking its environment and care."}
          action={<Button onClick={() => setCreating(true)}><Plus className="h-4 w-4" /> Add plant</Button>}
        />
      )}

      <Dialog open={creating} onClose={() => setCreating(false)} title="Add a plant">
        <PlantForm initial={EMPTY_FORM} speciesOptions={speciesNames} onSubmit={createPlant} onCancel={() => setCreating(false)} busy={busy} error={formError} />
      </Dialog>

      <Dialog open={Boolean(editing)} onClose={() => setEditing(null)} title={`Edit · ${editing?.name || ""}`}>
        {editing ? (
          <PlantForm
            initial={{
              name: editing.name || "",
              species: editing.species || "",
              location: editing.location || "",
              image_url: editing.image_url || "",
              care_notes: editing.care_notes || "",
              growth_stage: editing.growth_stage || "unknown",
            }}
            speciesOptions={speciesNames}
            onSubmit={updatePlant}
            onCancel={() => setEditing(null)}
            busy={busy}
            error={formError}
          />
        ) : null}
      </Dialog>

      <Dialog
        open={Boolean(deleting)}
        onClose={() => setDeleting(null)}
        title={`Delete ${deleting?.name || "plant"}?`}
        footer={
          <>
            <Button variant="outline" onClick={() => setDeleting(null)} disabled={busy}>
              Cancel
            </Button>
            <Button variant="danger" onClick={removePlant} disabled={busy}>
              {busy ? "Deleting…" : "Delete plant"}
            </Button>
          </>
        }
      >
        <p className="text-sm text-muted-foreground">
          This removes the plant and its sensor readings, alerts, assessments and predictions. Care activities stay in
          your history.
        </p>
      </Dialog>

      {carePlant ? (
        <CareDialog
          open
          plants={plants || []}
          defaultPlantId={carePlant.id}
          onClose={() => setCarePlant(null)}
          onLogged={handleLogged}
        />
      ) : null}
    </div>
  );
}