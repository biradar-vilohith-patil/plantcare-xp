import { useState } from "react";
import { Link } from "react-router-dom";
import { AlertTriangle, RefreshCw } from "lucide-react";
import { apiPost } from "../lib/api";
import { useApi } from "../lib/hooks";
import { STATUS_LABELS, STATUS_TONES } from "../lib/labels";
import { fmtNumber, formatDateTime, timeAgo } from "../lib/format";
import { Badge, Button, Card, EmptyState, InlineMessage, SectionHeader, Skeleton } from "../components/ui";

export default function HealthPage() {
  const alerts = useApi("/api/alerts?open_only=true&limit=200");
  const plants = useApi("/api/plants");
  const [busy, setBusy] = useState(null);
  const [message, setMessage] = useState(null);

  async function resolve(alertId) {
    setBusy(alertId);
    setMessage(null);
    try {
      await apiPost(`/api/alerts/${alertId}/resolve`);
      await Promise.all([alerts.reload(), plants.reload()]);
    } catch (err) {
      setMessage(err.message);
    } finally {
      setBusy(null);
    }
  }

  async function reevaluateAll() {
    const list = plants.data || [];
    if (!list.length) return;
    setBusy("all");
    setMessage(null);
    try {
      for (const plant of list) {
        await apiPost(`/api/plants/${plant.id}/evaluate`);
      }
      setMessage(`Re-evaluated ${list.length} plant(s) against their species ranges.`);
      await Promise.all([alerts.reload(), plants.reload()]);
    } catch (err) {
      setMessage(err.message);
    } finally {
      setBusy(null);
    }
  }

  const openAlerts = alerts.data || [];
  const plantList = plants.data || [];

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-muted-foreground">Health</p>
          <h1 className="font-heading text-3xl">Plant health & alerts</h1>
          <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
            Plants are judged only against the ranges configured for their species. A condition that clears resolves
            its own alert on the next assessment.
          </p>
        </div>
        <Button variant="outline" onClick={reevaluateAll} disabled={busy !== null || !plantList.length}>
          <RefreshCw className="h-4 w-4" /> {busy === "all" ? "Re-evaluating…" : "Re-evaluate all plants"}
        </Button>
      </div>

      {message ? <InlineMessage tone="info">{message}</InlineMessage> : null}
      {alerts.error ? <InlineMessage tone="error">{alerts.error}</InlineMessage> : null}

      <div>
        <SectionHeader
          eyebrow="Open alerts"
          title={openAlerts.length ? `${openAlerts.length} open alert${openAlerts.length === 1 ? "" : "s"}` : "No open alerts"}
        />
        {alerts.loading && !alerts.data ? (
          <Skeleton className="h-32 w-full" />
        ) : openAlerts.length ? (
          <div className="space-y-3">
            {openAlerts.map((alert) => (
              <Card key={alert.id} className="flex flex-wrap items-start justify-between gap-3">
                <div className="flex gap-3">
                  <AlertTriangle
                    className={`mt-0.5 h-5 w-5 ${alert.severity === "critical" ? "text-red-600" : "text-amber-600"}`}
                  />
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <Link to={`/plants/${alert.plant_id}`} className="font-medium hover:underline">
                        {alert.plant_name || "Plant"}
                      </Link>
                      <Badge tone={alert.severity === "critical" ? "critical" : "warning"}>{alert.severity}</Badge>
                      <Badge>{alert.alert_type}</Badge>
                    </div>
                    <p className="mt-1 text-sm">{alert.message}</p>
                    <p className="mt-1 text-xs text-muted-foreground">
                      {alert.metric || "Metric"}
                      {alert.observed_value !== null && alert.observed_value !== undefined
                        ? ` · observed ${fmtNumber(alert.observed_value)}`
                        : ""}
                      {alert.expected_range ? ` · expected ${alert.expected_range}` : ""} · raised {timeAgo(alert.created_at)}
                    </p>
                  </div>
                </div>
                <Button size="sm" variant="outline" onClick={() => resolve(alert.id)} disabled={busy !== null}>
                  {busy === alert.id ? "Resolving…" : "Mark resolved"}
                </Button>
              </Card>
            ))}
          </div>
        ) : (
          <EmptyState
            icon={AlertTriangle}
            title="Nothing needs attention"
            description="Alerts appear here when a measured value falls outside the species range, a reading is missing a metric, or data is stale."
          />
        )}
      </div>

      <div>
        <SectionHeader eyebrow="Collection" title="Health by plant" />
        <Card className="p-0">
          {plants.loading && !plants.data ? (
            <div className="p-5">
              <Skeleton className="h-24 w-full" />
            </div>
          ) : plantList.length ? (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left text-xs text-muted-foreground">
                    <th className="px-4 py-2 font-medium">Plant</th>
                    <th className="px-4 py-2 font-medium">Status</th>
                    <th className="px-4 py-2 font-medium">Reason</th>
                    <th className="px-4 py-2 font-medium">Last reading</th>
                  </tr>
                </thead>
                <tbody>
                  {plantList.map((plant) => (
                    <tr key={plant.id} className="border-t border-border">
                      <td className="px-4 py-2">
                        <Link to={`/plants/${plant.id}`} className="font-medium hover:underline">
                          {plant.name}
                        </Link>
                        <p className="text-xs text-muted-foreground">{plant.species || "Species not recorded"}</p>
                      </td>
                      <td className="px-4 py-2">
                        <Badge tone={STATUS_TONES[plant.health_status] || "unknown"}>
                          {STATUS_LABELS[plant.health_status] || "No data"}
                        </Badge>
                      </td>
                      <td className="max-w-md px-4 py-2 text-xs text-muted-foreground">
                        {plant.health_reason || "No assessment yet."}
                      </td>
                      <td className="px-4 py-2 text-xs text-muted-foreground">
                        {plant.latest_reading ? formatDateTime(plant.latest_reading.recorded_at) : "—"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="p-5">
              <p className="text-sm text-muted-foreground">
                No plants yet. <Link to="/plants" className="font-medium text-primary hover:underline">Add your first plant</Link>.
              </p>
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}