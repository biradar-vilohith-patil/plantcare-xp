import { useEffect, useState } from "react";
import { apiPost } from "../lib/api";
import { ACTIVITY_OPTIONS } from "../lib/labels";
import { Button, Dialog, Field, InlineMessage, Input, Select } from "./ui";

/** Log a care activity for a plant. XP (and the daily bonus) is awarded by the backend only. */
export default function CareDialog({ open, onClose, plants = [], defaultPlantId = null, onLogged }) {
  const [plantId, setPlantId] = useState(defaultPlantId || plants[0]?.id || "");
  const [activityType, setActivityType] = useState("watering");
  const [description, setDescription] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => {
    if (!open) return;
    setPlantId(defaultPlantId || plants[0]?.id || "");
    setActivityType("watering");
    setDescription("");
    setError(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, defaultPlantId]);

  if (!open) return null;

  async function submit(event) {
    event.preventDefault();
    if (!plantId) return;
    setBusy(true);
    setError(null);
    try {
      const result = await apiPost("/api/care/activities", {
        plant_id: plantId,
        activity_type: activityType,
        description: description.trim() || undefined,
      });
      onLogged?.(result);
      onClose?.();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open onClose={onClose} title="Log care">
      <form className="space-y-3" onSubmit={submit}>
        {plants.length > 1 ? (
          <Field label="Plant">
            <Select value={plantId} onChange={(event) => setPlantId(event.target.value)}>
              {plants.map((plant) => (
                <option key={plant.id} value={plant.id}>
                  {plant.name}
                </option>
              ))}
            </Select>
          </Field>
        ) : null}
        <Field label="Care activity">
          <Select value={activityType} onChange={(event) => setActivityType(event.target.value)}>
            {ACTIVITY_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label} · +{option.xp} XP
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Note (optional)">
          <Input
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            maxLength={300}
            placeholder="Anything worth remembering"
          />
        </Field>
        <p className="text-xs text-muted-foreground">
          XP is awarded by the backend, once per task per plant each day. Caring for every plant in a day adds a 15 XP
          bonus.
        </p>
        {error ? <InlineMessage tone="error">{error}</InlineMessage> : null}
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button type="submit" disabled={busy || !plantId}>
            {busy ? "Logging…" : "Log care"}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}