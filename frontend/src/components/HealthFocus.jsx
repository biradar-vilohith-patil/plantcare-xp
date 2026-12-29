import { Link } from "react-router-dom";
import { ShieldCheck } from "lucide-react";
import { Badge, Card, SectionHeader } from "./ui";

/** Open alerts and the plants that need a look. */
export default function HealthFocus({ plants = [], alerts = [] }) {
  const attentionPlants = plants.filter((plant) => ["warning", "critical"].includes(plant.health_status));
  return (
    <section>
      <SectionHeader title="Plant health" />
      <Card className="space-y-3">
        {alerts.length ? (
          alerts.slice(0, 4).map((alert) => (
            <div key={alert.id} className="rounded-lg border border-border p-3">
              <div className="flex items-center justify-between gap-2">
                <p className="text-sm font-medium">{alert.plant_name || "Plant"}</p>
                <Badge tone={alert.severity === "critical" ? "critical" : "warning"}>{alert.severity}</Badge>
              </div>
              <p className="mt-1 text-xs text-muted-foreground">{alert.message}</p>
            </div>
          ))
        ) : (
          <p className="text-sm text-muted-foreground">
            No open alerts.{" "}
            {plants.length
              ? "Every checked plant is inside its configured ranges."
              : "Health checks begin once a reading arrives."}
          </p>
        )}
        {attentionPlants.length ? (
          <p className="text-xs text-muted-foreground">
            Needs attention: {attentionPlants.map((plant) => plant.name).join(", ")}.
          </p>
        ) : null}
        <Link to="/health" className="inline-flex items-center gap-1 text-sm font-medium text-primary hover:underline">
          <ShieldCheck className="h-4 w-4" /> Review plant health
        </Link>
      </Card>
    </section>
  );
}