import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { PlayCircle, Wifi } from "lucide-react";
import { apiPost } from "../lib/api";
import { useApi, usePolling } from "../lib/hooks";
import { DATA_SOURCE_LABELS, METRIC_DEFS } from "../lib/labels";
import { fmtNumber, formatDateTime, timeAgo } from "../lib/format";
import {
  Badge,
  Button,
  Card,
  EmptyState,
  InlineMessage,
  SectionHeader,
  Select,
  Skeleton,
} from "../components/ui";
import SensorChart from "../components/SensorChart";

export default function SensorsPage() {
  const plants = useApi("/api/plants");
  const devices = useApi("/api/devices");
  const [plantId, setPlantId] = useState("");
  const [metricKey, setMetricKey] = useState("soil_moisture");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState(null);

  useEffect(() => {
    if (!plantId && plants.data?.length) setPlantId(plants.data[0].id);
  }, [plants.data, plantId]);

  const detail = useApi(plantId ? `/api/plants/${plantId}` : null, { enabled: Boolean(plantId) });
  usePolling(detail.reload, 20000, Boolean(plantId));

  const readings = detail.data?.readings || [];
  const latest = detail.data?.latest_reading || null;
  const threshold = detail.data?.threshold || null;
  const metric = METRIC_DEFS.find((item) => item.key === metricKey) || METRIC_DEFS[0];

  async function simulate() {
    if (!plantId) return;
    setBusy(true);
    setMessage(null);
    try {
      const result = await apiPost(`/api/plants/${plantId}/simulate-reading`);
      setMessage(
        result.prediction
          ? `Sample reading stored · prediction: ${result.prediction.prediction}`
          : `Sample reading stored. ${result.prediction_note || ""}`
      );
      await detail.reload();
      await plants.reload();
    } catch (err) {
      setMessage(err.message);
    } finally {
      setBusy(false);
    }
  }

  if (plants.loading && !plants.data) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-20 w-full" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  return (
    <div className="space-y-8">
      <div>
        <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-muted-foreground">Hardware</p>
        <h1 className="font-heading text-3xl">Sensor monitoring</h1>
        <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
          Readings posted by your ESP32-C3 arrive here. Sample readings are generated in-app and always labelled as
          such. The page refreshes every 20 seconds while visible.
        </p>
      </div>

      {plants.error ? <InlineMessage tone="error">{plants.error}</InlineMessage> : null}

      {!plants.data?.length ? (
        <EmptyState
          icon={Wifi}
          title="No plants to monitor yet"
          description="Add a plant first, then register a device or generate a sample reading."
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
                {plants.data.map((plant) => (
                  <option key={plant.id} value={plant.id}>
                    {plant.name}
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
            <Button onClick={simulate} disabled={busy || !plantId}>
              <PlayCircle className="h-4 w-4" /> {busy ? "Generating…" : "Send sample reading"}
            </Button>
          </div>

          {message ? <InlineMessage tone="info">{message}</InlineMessage> : null}

          <div>
            <SectionHeader
              eyebrow="Latest"
              title={latest ? `${formatDateTime(latest.recorded_at)}` : "No reading yet"}
              description={
                latest
                  ? `${latest.plant_name || "Plant"} · ${DATA_SOURCE_LABELS[latest.source] || latest.source}${latest.device_id ? ` · ${latest.device_id}` : ""} · ${timeAgo(latest.recorded_at)}`
                  : "Register a device in Setup & Docs or send a sample reading to get started."
              }
            />
            {latest ? (
              <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                {METRIC_DEFS.map((item) => {
                  const value = latest[item.key];
                  const low = threshold?.[item.min];
                  const high = threshold?.[item.max];
                  const outside =
                    typeof low === "number" &&
                    typeof high === "number" &&
                    value !== null &&
                    value !== undefined &&
                    (value < low || value > high);
                  return (
                    <Card key={item.key} className="p-4">
                      <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
                        {item.label}
                      </p>
                      <p className="mt-2 font-heading text-2xl">
                        {value === null || value === undefined ? "—" : `${fmtNumber(value)} ${item.unit}`}
                      </p>
                      <p className="mt-1 text-xs text-muted-foreground">
                        {typeof low === "number" && typeof high === "number"
                          ? `Range ${fmtNumber(low)}–${fmtNumber(high)} ${item.unit}${outside ? " · outside range" : " · in range"}`
                          : "No species range configured"}
                      </p>
                    </Card>
                  );
                })}
              </div>
            ) : null}
          </div>

          <div>
            <SectionHeader eyebrow="Trend" title={`${metric.label} over time`} />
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
              <p className="mt-2 text-xs text-muted-foreground">The newest 200 stored readings for this plant.</p>
            </Card>
          </div>

          <div>
            <SectionHeader eyebrow="History" title="Stored readings" />
            <Card className="p-0">
              {readings.length ? (
                <div className="overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="text-left text-muted-foreground">
                        <th className="px-4 py-2 font-medium">Recorded</th>
                        <th className="px-4 py-2 font-medium">Soil %</th>
                        <th className="px-4 py-2 font-medium">Temp °C</th>
                        <th className="px-4 py-2 font-medium">Humidity %</th>
                        <th className="px-4 py-2 font-medium">Light lx</th>
                        <th className="px-4 py-2 font-medium">Source</th>
                      </tr>
                    </thead>
                    <tbody>
                      {readings.slice(0, 20).map((reading) => (
                        <tr key={reading.id} className="border-t border-border">
                          <td className="px-4 py-2">{formatDateTime(reading.recorded_at)}</td>
                          <td className="px-4 py-2">{fmtNumber(reading.soil_moisture)}</td>
                          <td className="px-4 py-2">{fmtNumber(reading.temperature)}</td>
                          <td className="px-4 py-2">{fmtNumber(reading.humidity)}</td>
                          <td className="px-4 py-2">{fmtNumber(reading.light_intensity)}</td>
                          <td className="px-4 py-2">
                            <Badge tone={reading.source === "sample" ? "warning" : "healthy"}>
                              {DATA_SOURCE_LABELS[reading.source] || reading.source}
                            </Badge>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <div className="p-5">
                  <p className="text-sm text-muted-foreground">No readings stored for this plant yet.</p>
                </div>
              )}
            </Card>
          </div>
        </>
      )}

      <div>
        <SectionHeader
          eyebrow="Devices"
          title="Registered devices"
          action={
            <Link to="/setup" className="text-sm font-medium text-primary hover:underline">
              Register a device
            </Link>
          }
        />
        <Card>
          {devices.data?.length ? (
            <ul className="space-y-2 text-sm">
              {devices.data.map((device) => (
                <li key={device.id} className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-2 last:border-0 last:pb-0">
                  <div>
                    <p className="font-medium">{device.device_name || device.device_id}</p>
                    <p className="text-xs text-muted-foreground">
                      {device.device_id} · {device.plant_name || "No plant assigned"} ·{" "}
                      {device.last_seen_at ? `last seen ${timeAgo(device.last_seen_at)}` : "never seen"}
                    </p>
                    {device.last_error ? <p className="text-xs text-red-600">Last rejected payload: {device.last_error}</p> : null}
                  </div>
                  <Badge tone={device.status === "active" ? "healthy" : "unknown"}>{device.status}</Badge>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted-foreground">
              No devices registered. <Link to="/setup" className="font-medium text-primary hover:underline">Open Setup & Docs</Link> to register an ESP32-C3 node.
            </p>
          )}
        </Card>
      </div>
    </div>
  );
}