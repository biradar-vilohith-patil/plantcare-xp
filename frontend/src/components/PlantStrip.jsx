import { Link } from "react-router-dom";
import { Sprout } from "lucide-react";
import { Badge, EmptyState, SectionHeader } from "./ui";
import { GROWTH_STAGE_LABELS, STATUS_LABELS, STATUS_TONES } from "../lib/labels";
import { fmtNumber, timeAgo } from "../lib/format";

/** The gardener's plants as a quick strip of cards. */
export default function PlantStrip({ plants = [] }) {
  return (
    <section>
      <SectionHeader
        title="My plants"
        action={
          <Link to="/plants" className="text-sm font-medium text-primary hover:underline">
            Manage plants
          </Link>
        }
      />
      {plants.length ? (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {plants.map((plant) => (
            <Link
              key={plant.id}
              to={`/plants/${plant.id}`}
              className="pc-panel block p-4 transition-transform hover:-translate-y-0.5"
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="font-heading text-lg leading-tight">{plant.name}</p>
                  <p className="text-xs text-muted-foreground">
                    {plant.species || "Species not recorded"} ·{" "}
                    {GROWTH_STAGE_LABELS[plant.growth_stage] || "Not recorded"}
                  </p>
                </div>
                <Badge tone={STATUS_TONES[plant.health_status] || "unknown"}>
                  {STATUS_LABELS[plant.health_status] || "No data"}
                </Badge>
              </div>
              <p className="mt-3 text-xs text-muted-foreground">
                {plant.latest_reading
                  ? `Soil ${fmtNumber(plant.latest_reading.soil_moisture)} % · ${fmtNumber(
                      plant.latest_reading.temperature
                    )} °C · ${fmtNumber(plant.latest_reading.humidity)} % RH · ${fmtNumber(
                      plant.latest_reading.light_intensity
                    )} lx`
                  : "No reading yet"}
              </p>
              <p className="mt-1 text-[11px] text-muted-foreground">
                {plant.latest_reading
                  ? `Last reading ${timeAgo(plant.latest_reading.recorded_at)}`
                  : "Awaiting data"}
              </p>
            </Link>
          ))}
        </div>
      ) : (
        <EmptyState
          icon={Sprout}
          title="No plants yet"
          description="Add your first plant to start tracking its environment and care."
          action={
            <Link
              to="/plants"
              className="inline-flex h-9 items-center rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground"
            >
              Add a plant
            </Link>
          }
        />
      )}
    </section>
  );
}