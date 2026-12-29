import { useState } from "react";
import { Link } from "react-router-dom";
import { AlertTriangle, BellRing, CheckCircle2, ShieldAlert } from "lucide-react";
import { apiGet, apiPost } from "../lib/api";
import { useApi } from "../lib/hooks";
import { formatDateTime } from "../lib/format";
import { Badge, Button, EmptyState, InlineMessage, SectionHeader, Skeleton } from "../components/ui";

export default function AlertsPage() {
  const { data: alerts, loading, error, reload } = useApi("/api/alerts");
  const [busyId, setBusyId] = useState(null);
  const [actionError, setActionError] = useState("");

  async function resolve(alertId) {
    setBusyId(alertId);
    setActionError("");
    try {
      await apiPost(`/api/alerts/${alertId}/resolve`, {});
      reload();
    } catch (err) {
      setActionError(err?.message || "Could not resolve the alert.");
    } finally {
      setBusyId(null);
    }
  }

  const list = Array.isArray(alerts) ? alerts : alerts?.items || [];
  const open = list.filter((alert) => !alert.is_resolved);
  const resolved = list.filter((alert) => alert.is_resolved);

  return (
    <div className="space-y-6">
      <SectionHeader
        eyebrow="Alerts"
        title="What your plants are asking for"
        description="Alerts are raised by the health rules when a measured value leaves the species range or a reading goes stale. Nothing is invented: an alert always cites the observed value and the expected range."
      />

      <InlineMessage>{error || actionError}</InlineMessage>

      {loading ? (
        <div className="space-y-3">
          <Skeleton className="h-24" />
          <Skeleton className="h-24" />
        </div>
      ) : !list.length ? (
        <EmptyState
          icon={BellRing}
          title="No alerts yet"
          description="Alerts appear here once a plant has sensor readings to judge. Register a device or generate a sample reading to test the pipeline."
          action={
            <Link to="/setup">
              <Button variant="outline">IoT device setup</Button>
            </Link>
          }
        />
      ) : (
        <div className="space-y-8">
          <section>
            <h2 className="mb-3 font-heading text-xl">Open ({open.length})</h2>
            {open.length ? (
              <div className="space-y-3">
                {open.map((alert) => (
                  <article key={alert.id} className="pc-panel flex flex-wrap items-start justify-between gap-4 p-5">
                    <div className="flex gap-3">
                      <span className="mt-0.5 rounded-xl bg-amber-100 p-2 text-amber-800">
                        <AlertTriangle className="h-4 w-4" />
                      </span>
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="font-medium">{alert.plant_name || "Plant"}</p>
                          <Badge tone={alert.severity === "critical" ? "critical" : "warning"}>{alert.severity}</Badge>
                          <Badge>{String(alert.alert_type || "").replace("_", " ")}</Badge>
                        </div>
                        <p className="mt-1 max-w-2xl text-sm text-muted-foreground">{alert.message}</p>
                        <p className="mt-1 text-xs text-muted-foreground">
                          {alert.expected_range ? `Expected ${alert.expected_range} · ` : ""}
                          Raised {formatDateTime(alert.created_at)}
                        </p>
                      </div>
                    </div>
                    <Button variant="outline" size="sm" disabled={busyId === alert.id} onClick={() => resolve(alert.id)}>
                      {busyId === alert.id ? "Resolving…" : "Mark resolved"}
                    </Button>
                  </article>
                ))}
              </div>
            ) : (
              <div className="pc-soft flex items-center gap-3 p-5 text-sm text-muted-foreground">
                <ShieldAlert className="h-4 w-4" /> No open alerts.
              </div>
            )}
          </section>

          {resolved.length ? (
            <section>
              <h2 className="mb-3 font-heading text-xl">Resolved ({resolved.length})</h2>
              <div className="space-y-2">
                {resolved.map((alert) => (
                  <article key={alert.id} className="pc-soft flex items-start gap-3 p-4 text-sm">
                    <CheckCircle2 className="mt-0.5 h-4 w-4 text-emerald-700" />
                    <div>
                      <p>
                        <span className="font-medium">{alert.plant_name || "Plant"}</span> · {alert.message}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        Raised {formatDateTime(alert.created_at)}
                        {alert.resolved_at ? ` · resolved ${formatDateTime(alert.resolved_at)}` : ""}
                      </p>
                    </div>
                  </article>
                ))}
              </div>
            </section>
          ) : null}
        </div>
      )}
    </div>
  );
}