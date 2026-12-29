import { useMemo, useState } from "react";
import {
  Area,
  AreaChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Activity, BarChart3, TrendingUp } from "lucide-react";
import { useApi } from "../lib/hooks";
import { METRIC_DEFS, STATUS_LABELS } from "../lib/labels";
import { fmtNumber, formatShortTime } from "../lib/format";
import { Badge, EmptyState, SectionHeader, Select, Skeleton } from "../components/ui";

function series(readings, key) {
  return [...(readings || [])]
    .reverse()
    .filter((row) => typeof row[key] === "number" && Number.isFinite(row[key]))
    .map((row) => ({ at: formatShortTime(row.recorded_at), value: row[key] }));
}

export default function AnalyticsPage() {
  const { data: dashboard, loading, error } = useApi("/api/dashboard");
  const [plantId, setPlantId] = useState("");

  const plants = dashboard?.plants || [];
  const activePlant = plants.find((plant) => plant.id === plantId) || plants[0] || null;
  const { data: detail } = useApi(activePlant ? `/api/plants/${activePlant.id}` : null, { enabled: Boolean(activePlant) });

  const readings = detail?.readings || [];
  const threshold = detail?.threshold || null;

  const summary = useMemo(() => {
    const rows = readings.slice(0, 30);
    const out = {};
    for (const metric of METRIC_DEFS) {
      const values = rows.map((row) => row[metric.key]).filter((value) => typeof value === "number");
      out[metric.key] = values.length
        ? { latest: values[0], avg: values.reduce((sum, v) => sum + v, 0) / values.length, min: Math.min(...values), max: Math.max(...values) }
        : null;
    }
    return out;
  }, [readings]);

  if (loading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-12 w-64" />
        <Skeleton className="h-72" />
        <Skeleton className="h-72" />
      </div>
    );
  }

  if (!plants.length) {
    return (
      <div className="space-y-6">
        <SectionHeader eyebrow="Analytics" title="Trends over time" />
        <EmptyState
          icon={BarChart3}
          title="Nothing to analyse yet"
          description="Add a plant and send a few sensor readings. Charts are drawn only from real stored readings."
        />
      </div>
    );
  }

  return (
    <div className="space-y-8">
      <SectionHeader
        eyebrow="Analytics"
        title="Trends over time"
        description="Averages, ranges and trends computed from your stored sensor readings. Readings marked as sample are included and labelled."
        action={
          <Select value={activePlant?.id || ""} onChange={(event) => setPlantId(event.target.value)} className="w-56">
            {plants.map((plant) => (
              <option key={plant.id} value={plant.id}>
                {plant.name}
              </option>
            ))}
          </Select>
        }
      />

      {error ? <p className="text-sm text-destructive">{error}</p> : null}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {METRIC_DEFS.map((metric) => {
          const stat = summary[metric.key];
          return (
            <div key={metric.key} className="pc-panel p-5">
              <p className="pc-eyebrow">{metric.label}</p>
              <p className="mt-2 font-heading text-3xl">
                {stat ? `${fmtNumber(stat.latest)}${metric.unit}` : "—"}
              </p>
              <p className="mt-1 text-xs text-muted-foreground">
                {stat
                  ? `30-reading avg ${fmtNumber(stat.avg)} · range ${fmtNumber(stat.min)}–${fmtNumber(stat.max)}`
                  : "No readings yet"}
              </p>
            </div>
          );
        })}
      </div>

      {!readings.length ? (
        <EmptyState
          icon={Activity}
          title="No readings for this plant"
          description="Charts appear after the first reading is received from a device or generated as a sample."
        />
      ) : (
        <>
          <div className="grid gap-4 lg:grid-cols-2">
            {METRIC_DEFS.map((metric) => (
              <section key={metric.key} className="pc-panel p-5">
                <div className="mb-3 flex items-center justify-between">
                  <h2 className="font-heading text-xl">{metric.label}</h2>
                  <Badge>{metric.unit}</Badge>
                </div>
                <div className="h-56">
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={series(readings, metric.key)} margin={{ top: 6, right: 8, left: -16, bottom: 0 }}>
                      <defs>
                        <linearGradient id={`grad-${metric.key}`} x1="0" y1="0" x2="0" y2="1">
                          <stop offset="0%" stopColor={metric.color} stopOpacity={0.35} />
                          <stop offset="100%" stopColor={metric.color} stopOpacity={0.02} />
                        </linearGradient>
                      </defs>
                      <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
                      <XAxis dataKey="at" tick={{ fontSize: 11 }} minTickGap={24} />
                      <YAxis tick={{ fontSize: 11 }} />
                      <Tooltip
                        contentStyle={{ borderRadius: 12, border: "1px solid hsl(var(--border))", fontSize: 12 }}
                        formatter={(value) => [`${fmtNumber(value)}${metric.unit}`, metric.label]}
                      />
                      <Area type="monotone" dataKey="value" stroke={metric.color} strokeWidth={2} fill={`url(#grad-${metric.key})`} />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
                {threshold ? (
                  <p className="mt-2 text-xs text-muted-foreground">
                    Configured range: {fmtNumber(threshold[metric.min])}–{fmtNumber(threshold[metric.max])}
                    {metric.unit}
                  </p>
                ) : null}
              </section>
            ))}
          </div>

          <section className="pc-panel p-5">
            <div className="mb-3 flex items-center gap-2">
              <TrendingUp className="h-4 w-4 text-primary" />
              <h2 className="font-heading text-xl">All metrics together</h2>
            </div>
            <div className="h-72">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart
                  data={[...readings]
                    .reverse()
                    .slice(-40)
                    .map((row) => ({
                      at: formatShortTime(row.recorded_at),
                      soil_moisture: row.soil_moisture,
                      temperature: row.temperature,
                      humidity: row.humidity,
                      light_intensity: row.light_intensity,
                    }))}
                  margin={{ top: 6, right: 12, left: -12, bottom: 0 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
                  <XAxis dataKey="at" tick={{ fontSize: 11 }} minTickGap={28} />
                  <YAxis tick={{ fontSize: 11 }} />
                  <Tooltip contentStyle={{ borderRadius: 12, border: "1px solid hsl(var(--border))", fontSize: 12 }} />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                  {METRIC_DEFS.map((metric) => (
                    <Line key={metric.key} type="monotone" dataKey={metric.key} name={metric.label} stroke={metric.color} strokeWidth={2} dot={false} />
                  ))}
                </LineChart>
              </ResponsiveContainer>
            </div>
            <p className="mt-2 text-xs text-muted-foreground">
              Metrics use different units, so read each series against its own summary above. Light intensity is in lux.
            </p>
          </section>
        </>
      )}

      {activePlant ? (
        <p className="text-sm text-muted-foreground">
          Current health for <span className="font-medium text-foreground">{activePlant.name}</span>:{" "}
          {STATUS_LABELS[activePlant.health_status] || "No data"}.
        </p>
      ) : null}
    </div>
  );
}