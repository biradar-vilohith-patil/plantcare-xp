import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { LineChart } from "lucide-react";
import { useApi } from "../lib/hooks";
import { ACTIVITY_LABELS, METRIC_DEFS, STATUS_LABELS, STATUS_TONES } from "../lib/labels";
import { fmtNumber, formatDateTime, timeAgo } from "../lib/format";
import { Badge, Card, EmptyState, InlineMessage, SectionHeader, Select, Skeleton } from "../components/ui";
import SensorChart from "../components/SensorChart";

const WINDOWS = [
  { value: 7, label: "Last 7 days" },
  { value: 30, label: "Last 30 days" },
  { value: 90, label: "Last 90 days" },
];

export default function GrowthPage() {
  const plants = useApi("/api/plants");
  const [plantId, setPlantId] = useState("");
  const [metricKey, setMetricKey] = useState("soil_moisture");
  const [days, setDays] = useState(30);

  useEffect(() => {
    if (!plantId && plants.data?.length) setPlantId(plants.data[0].id);
  }, [plants.data, plantId]);

  const detail = useApi(plantId ? `/api/plants/${plantId}` : null, { enabled: Boolean(plantId) });
  const metric = METRIC_DEFS.find((item) => item.key === metricKey) || METRIC_DEFS[0];

  if (plants.loading && !plants.data) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-20 w-full" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  const plant = detail.data?.plant;
  const allReadings = detail.data?.readings || [];
  const cutoff = Date.now() - days * 86400000;
  const readings = allReadings.filter((reading) => new Date(reading.recorded_at).getTime() >= cutoff);
  const values = readings.map((reading) => reading[metric.key]).filter((value) => typeof value === "number");
  const activities = (detail.data?.activities || []).filter(
    (activity) => new Date(activity.completed_at).getTime() >= cutoff
  );
  const assessments = (detail.data?.assessments || []).filter(
    (assessment) => new Date(assessment.assessed_at).getTime() >= cutoff
  );

  return (
    <div className="space-y-8">
      <div>
        <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-muted-foreground">History</p>
        <h1 className="font-heading text-3xl">Growth history</h1>
        <p className="mt-1 max-w-3xl text-sm text-muted-foreground">
          Sensor trends, care activities and health changes for one plant. Sensors describe the environment, not
          biological growth: the growth stage shown is self-reported by the owner.
        </p>
      </div>

      {plants.error ? <InlineMessage tone="error">{plants.error}</InlineMessage> : null}

      {!plants.data?.length ? (
        <EmptyState
          icon={LineChart}
          title="No plants to review yet"
          description="Add a plant and collect some readings to build a history."
          action={
            <Link to="/plants" className="inline-flex h-9 items-center rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground">
              Add a plant
            </Link>
          }
        />
      ) : (
        <>
          <div className="flex flex-wrap items-end gap-3">
            <label className="block">
              <span className="mb-1 block text-xs font-semibold uppercase tracking-wide text-muted-foreground">Plant</span>
              <Select value={plantId} onChange={(event) => setPlantId(event.target.value)} className="w-56">
                {plants.data.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name}
                  </option>
                ))}
              </Select>
            </label>
            <label className="block">
              <span className="mb-1 block text-xs font-semibold uppercase tracking-wide text-muted-foreground">Metric</span>
              <Select value={metricKey} onChange={(event) => setMetricKey(event.target.value)} className="w-44">
                {METRIC_DEFS.map((item) => (
                  <option key={item.key} value={item.key}>
                    {item.label}
                  </option>
                ))}
              </Select>
            </label>
            <label className="block">
              <span className="mb-1 block text-xs font-semibold uppercase tracking-wide text-muted-foreground">Window</span>
              <Select value={days} onChange={(event) => setDays(Number(event.target.value))} className="w-40">
                {WINDOWS.map((window) => (
                  <option key={window.value} value={window.value}>
                    {window.label}
                  </option>
                ))}
              </Select>
            </label>
          </div>

          {detail.error ? <InlineMessage tone="error">{detail.error}</InlineMessage> : null}

          <div>
            <SectionHeader
              eyebrow={plant ? `${plant.name} · ${plant.species || "species not recorded"}` : "Trend"}
              title={`${metric.label} — ${WINDOWS.find((window) => window.value === days)?.label.toLowerCase()}`}
            />
            <Card>
              {detail.loading && !detail.data ? (
                <Skeleton className="h-60 w-full" />
              ) : (
                <SensorChart
                  readings={readings}
                  metricKey={metric.key}
                  label={metric.label}
                  unit={metric.unit}
                  color={metric.color}
                />
              )}
              <div className="mt-4 grid grid-cols-2 gap-3 text-xs sm:grid-cols-4">
                <div className="rounded-lg bg-secondary/60 p-3">
                  <p className="text-muted-foreground">Readings</p>
                  <p className="font-heading text-lg">{readings.length}</p>
                </div>
                <div className="rounded-lg bg-secondary/60 p-3">
                  <p className="text-muted-foreground">Average {metric.label.toLowerCase()}</p>
                  <p className="font-heading text-lg">
                    {values.length ? `${fmtNumber(values.reduce((sum, value) => sum + value, 0) / values.length)} ${metric.unit}` : "—"}
                  </p>
                </div>
                <div className="rounded-lg bg-secondary/60 p-3">
                  <p className="text-muted-foreground">Minimum</p>
                  <p className="font-heading text-lg">{values.length ? `${fmtNumber(Math.min(...values))} ${metric.unit}` : "—"}</p>
                </div>
                <div className="rounded-lg bg-secondary/60 p-3">
                  <p className="text-muted-foreground">Maximum</p>
                  <p className="font-heading text-lg">{values.length ? `${fmtNumber(Math.max(...values))} ${metric.unit}` : "—"}</p>
                </div>
              </div>
            </Card>
          </div>

          <div className="grid gap-6 lg:grid-cols-2">
            <div>
              <SectionHeader eyebrow="Care" title="Care timeline" />
              <Card>
                {activities.length ? (
                  <ul className="space-y-3 text-sm">
                    {activities.map((activity) => (
                      <li key={activity.id} className="flex items-start justify-between gap-3 border-b border-border pb-2 last:border-0 last:pb-0">
                        <div>
                          <p className="font-medium">{ACTIVITY_LABELS[activity.activity_type] || activity.activity_type}</p>
                          <p className="text-xs text-muted-foreground">{activity.description}</p>
                        </div>
                        <div className="text-right text-xs text-muted-foreground">
                          <p>+{activity.xp_awarded} XP</p>
                          <p>{timeAgo(activity.completed_at)}</p>
                        </div>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-sm text-muted-foreground">No care logged in this window.</p>
                )}
              </Card>
            </div>

            <div>
              <SectionHeader eyebrow="Health" title="Health changes" />
              <Card>
                {assessments.length ? (
                  <ul className="space-y-3 text-sm">
                    {assessments.map((assessment) => (
                      <li key={assessment.id} className="border-b border-border pb-2 last:border-0 last:pb-0">
                        <div className="flex items-center justify-between gap-2">
                          <Badge tone={STATUS_TONES[assessment.status] || "unknown"}>
                            {STATUS_LABELS[assessment.status] || assessment.status}
                          </Badge>
                          <span className="text-xs text-muted-foreground">{formatDateTime(assessment.assessed_at)}</span>
                        </div>
                        <p className="mt-1 text-xs text-muted-foreground">{assessment.summary}</p>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-sm text-muted-foreground">
                    No health assessments in this window. Use “Evaluate health” on the plant page to score it now.
                  </p>
                )}
              </Card>
            </div>
          </div>
        </>
      )}
    </div>
  );
}