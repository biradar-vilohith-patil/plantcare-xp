import { useState } from "react";
import { Link, useParams } from "react-router-dom";
import { ArrowLeft, Brain, Droplets, Lightbulb, PlayCircle, Thermometer, Wind } from "lucide-react";
import { apiPost } from "../lib/api";
import { useApi } from "../lib/hooks";
import {
  ACTIVITY_LABELS,
  GROWTH_STAGE_LABELS,
  METRIC_DEFS,
  STATUS_LABELS,
  STATUS_TONES,
} from "../lib/labels";
import { fmtNumber, formatDateTime, timeAgo } from "../lib/format";
import { Badge, Button, Card, EmptyState, InlineMessage, SectionHeader, Skeleton } from "../components/ui";
import SensorChart from "../components/SensorChart";

const METRIC_ICONS = { soil_moisture: Droplets, temperature: Thermometer, humidity: Wind, light_intensity: Lightbulb };

export default function PlantDetailPage() {
  const { plantId } = useParams();
  const { data, loading, error, reload } = useApi(`/api/plants/${plantId}`);
  const [metricKey, setMetricKey] = useState("soil_moisture");
  const [busy, setBusy] = useState(null);
  const [message, setMessage] = useState(null);

  if (loading && !data) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-24 w-full" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }
  if (error) {
    return (
      <div className="space-y-3">
        <InlineMessage tone="error">{error}</InlineMessage>
        <Link to="/plants" className="text-sm font-medium text-primary hover:underline">
          Back to plants
        </Link>
      </div>
    );
  }
  if (!data) return null;

  const {
    plant,
    latest_reading: latest,
    threshold,
    readings = [],
    alerts = [],
    activities = [],
    assessments = [],
    predictions = [],
    devices = [],
  } = data;
  const metric = METRIC_DEFS.find((item) => item.key === metricKey) || METRIC_DEFS[0];
  const openAlerts = alerts.filter((alert) => !alert.is_resolved);
  const latestAssessment = assessments[0];

  async function evaluate() {
    setBusy("evaluate");
    setMessage(null);
    try {
      const result = await apiPost(`/api/plants/${plantId}/evaluate`);
      setMessage(`Health: ${STATUS_LABELS[result.assessment.status] || result.assessment.status}. ${result.assessment.summary}`);
      await reload();
    } catch (err) {
      setMessage(err.message);
    } finally {
      setBusy(null);
    }
  }

  async function simulate() {
    setBusy("simulate");
    setMessage(null);
    try {
      const result = await apiPost(`/api/plants/${plantId}/simulate-reading`);
      const prediction = result.prediction
        ? `Prediction: ${result.prediction.prediction}${result.prediction.confidence !== null ? ` (${Math.round(result.prediction.confidence * 100)} % confidence)` : ""}.`
        : result.prediction_note || "";
      setMessage(`Sample reading stored. ${prediction}`);
      await reload();
    } catch (err) {
      setMessage(err.message);
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="space-y-8">
      <div>
        <Link to="/plants" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
          <ArrowLeft className="h-4 w-4" /> All plants
        </Link>
        <div className="mt-3 flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-3">
              <h1 className="font-heading text-3xl">{plant.name}</h1>
              <Badge tone={STATUS_TONES[plant.health_status] || "unknown"}>
                {STATUS_LABELS[plant.health_status] || "No data"}
              </Badge>
            </div>
            <p className="mt-1 text-sm text-muted-foreground">
              {plant.species || "Species not recorded"}
              {plant.location ? ` · ${plant.location}` : ""} · {GROWTH_STAGE_LABELS[plant.growth_stage] || "Not recorded"}
              {plant.date_added ? ` · Added ${formatDateTime(plant.date_added)}` : ""}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={evaluate} disabled={busy !== null}>
              {busy === "evaluate" ? "Evaluating…" : "Evaluate health"}
            </Button>
            <Button onClick={simulate} disabled={busy !== null}>
              <PlayCircle className="h-4 w-4" /> {busy === "simulate" ? "Generating…" : "Simulate reading"}
            </Button>
          </div>
        </div>
        {message ? <div className="mt-4"><InlineMessage tone="info">{message}</InlineMessage></div> : null}
        {plant.care_notes ? <p className="mt-4 max-w-3xl text-sm text-muted-foreground">{plant.care_notes}</p> : null}
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <SectionHeader eyebrow="Health" title="Why this status" />
          <p className="text-sm">{plant.health_reason || "No health assessment yet."}</p>
          {latestAssessment ? (
            <>
              <p className="mt-2 text-xs text-muted-foreground">
                Assessed {formatDateTime(latestAssessment.assessed_at)}
                {latestAssessment.used_fallback ? " · fallback ranges used (no species ranges configured)" : ""}
              </p>
              {Array.isArray(latestAssessment.issues_json) && latestAssessment.issues_json.length ? (
                <ul className="mt-3 space-y-2">
                  {latestAssessment.issues_json.map((issue, index) => (
                    <li key={`${issue.alert_type}-${index}`} className="rounded-lg border border-border p-3 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-medium">{issue.metric || issue.alert_type}</span>
                        <Badge tone={issue.severity === "critical" ? "critical" : "warning"}>{issue.severity}</Badge>
                      </div>
                      <p className="mt-1 text-muted-foreground">{issue.message}</p>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mt-3 text-xs text-muted-foreground">No issues were found in the latest assessment.</p>
              )}
            </>
          ) : null}
        </Card>

        <Card>
          <SectionHeader eyebrow="Species ranges" title={threshold?.species || "No ranges configured"} />
          {threshold ? (
            <ul className="space-y-2 text-sm">
              {METRIC_DEFS.map((item) => (
                <li key={item.key} className="flex items-center justify-between border-b border-border pb-2 last:border-0 last:pb-0">
                  <span className="text-muted-foreground">{item.label}</span>
                  <span className="font-medium">
                    {fmtNumber(threshold[item.min])}–{fmtNumber(threshold[item.max])} {item.unit}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted-foreground">
              This species has no configured ranges, so the general fallback ranges are used and the assessment says so.
            </p>
          )}
          {threshold?.notes ? <p className="mt-3 text-xs text-muted-foreground">{threshold.notes}</p> : null}
        </Card>
      </div>

      <div>
        <SectionHeader
          eyebrow="Latest reading"
          title={latest ? `Measured ${formatDateTime(latest.recorded_at)}` : "No reading yet"}
          description={latest ? `Source: ${latest.source === "sample" ? "sample reading generated in-app" : "device reading"}` : undefined}
        />
        {latest ? (
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {METRIC_DEFS.map((item) => {
              const Icon = METRIC_ICONS[item.key];
              const value = latest[item.key];
              const low = threshold?.[item.min];
              const high = threshold?.[item.max];
              const outside = typeof low === "number" && typeof high === "number" && value !== null && value !== undefined && (value < low || value > high);
              return (
                <Card key={item.key} className="p-4">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">{item.label}</span>
                    <Icon className="h-4 w-4 text-muted-foreground" />
                  </div>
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
        ) : (
          <EmptyState
            icon={Droplets}
            title="No sensor reading yet"
            description="Register a device in Setup & Docs, or generate a sample reading with the button above."
          />
        )}
      </div>

      <div>
        <SectionHeader
          eyebrow="Trends"
          title="Readings"
          action={
            <select
              value={metricKey}
              onChange={(event) => setMetricKey(event.target.value)}
              className="h-8 rounded-lg border border-input bg-card px-2 text-xs"
              aria-label="Metric to chart"
            >
              {METRIC_DEFS.map((item) => (
                <option key={item.key} value={item.key}>
                  {item.label}
                </option>
              ))}
            </select>
          }
        />
        <Card>
          <SensorChart readings={readings} metricKey={metric.key} label={metric.label} unit={metric.unit} color={metric.color} />
          <p className="mt-2 text-xs text-muted-foreground">
            Stored readings, newest last. Readings describe the environment, not biological growth.
          </p>
        </Card>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <div>
          <SectionHeader eyebrow="Machine learning" title="Predictions" />
          <Card className="space-y-3">
            {predictions.length ? (
              predictions.map((prediction) => (
                <div key={prediction.id} className="rounded-lg border border-border p-3">
                  <div className="flex items-center justify-between gap-2">
                    <p className="flex items-center gap-2 text-sm font-medium">
                      <Brain className="h-4 w-4 text-primary" /> {prediction.prediction}
                    </p>
                    <Badge tone="purple">{prediction.task_type}</Badge>
                  </div>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {prediction.model_name}
                    {prediction.confidence !== null && prediction.confidence !== undefined
                      ? ` · ${Math.round(prediction.confidence * 100)} % confidence`
                      : ""}{" "}
                    · {prediction.trigger === "reading" ? "triggered by a reading" : "manual run"} ·{" "}
                    {formatDateTime(prediction.created_at)}
                  </p>
                </div>
              ))
            ) : (
              <p className="text-sm text-muted-foreground">
                No predictions yet. Train a model in the ML Lab, then run a prediction for this plant.
              </p>
            )}
            <Link to="/ml" className="inline-flex text-sm font-medium text-primary hover:underline">
              Open the ML Lab
            </Link>
          </Card>
        </div>

        <div>
          <SectionHeader eyebrow="Alerts" title={openAlerts.length ? `${openAlerts.length} open alert(s)` : "Alerts"} />
          <Card className="space-y-2">
            {alerts.length ? (
              alerts.slice(0, 6).map((alert) => (
                <div key={alert.id} className="flex items-start justify-between gap-2 rounded-lg border border-border p-3 text-xs">
                  <div>
                    <p className="font-medium">{alert.metric || alert.alert_type}</p>
                    <p className="mt-0.5 text-muted-foreground">{alert.message}</p>
                  </div>
                  <Badge tone={alert.is_resolved ? "unknown" : alert.severity === "critical" ? "critical" : "warning"}>
                    {alert.is_resolved ? "resolved" : alert.severity}
                  </Badge>
                </div>
              ))
            ) : (
              <p className="text-sm text-muted-foreground">No alerts have been raised for this plant.</p>
            )}
          </Card>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <div>
          <SectionHeader eyebrow="Care" title="Care history" />
          <Card>
            {activities.length ? (
              <ul className="space-y-2 text-sm">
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
              <p className="text-sm text-muted-foreground">No care logged for this plant yet. Use “Log care” on the plants page.</p>
            )}
          </Card>
        </div>

        <div>
          <SectionHeader eyebrow="Hardware" title="Devices" />
          <Card>
            {devices.length ? (
              <ul className="space-y-2 text-sm">
                {devices.map((device) => (
                  <li key={device.id} className="flex items-center justify-between gap-3 border-b border-border pb-2 last:border-0 last:pb-0">
                    <div>
                      <p className="font-medium">{device.device_name || device.device_id}</p>
                      <p className="text-xs text-muted-foreground">
                        {device.device_id} · {device.last_seen_at ? `last seen ${timeAgo(device.last_seen_at)}` : "never seen"}
                      </p>
                    </div>
                    <Badge tone={device.status === "active" ? "healthy" : "unknown"}>{device.status}</Badge>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-muted-foreground">
                No device registered for this plant. <Link to="/setup" className="font-medium text-primary hover:underline">Register one in Setup & Docs</Link>.
              </p>
            )}
          </Card>
        </div>
      </div>
    </div>
  );
}