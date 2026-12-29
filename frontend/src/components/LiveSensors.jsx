import { Droplets, Lightbulb, Thermometer, Wind } from "lucide-react";
import { Card, EmptyState } from "./ui";
import { METRIC_DEFS } from "../lib/labels";
import { fmtNumber } from "../lib/format";

const METRIC_ICONS = { soil_moisture: Droplets, temperature: Thermometer, humidity: Wind, light_intensity: Lightbulb };

function inRange(value, threshold, metric) {
  if (value === null || value === undefined || !threshold) return null;
  const low = threshold[metric.min];
  const high = threshold[metric.max];
  if (typeof low !== "number" || typeof high !== "number") return null;
  return value >= low && value <= high;
}

/** The newest reading, with the species range drawn on each bar. */
export default function LiveSensors({ reading, threshold }) {
  if (!reading) {
    return (
      <EmptyState
        icon={Droplets}
        title="No sensor reading received yet"
        description="Register an ESP32-C3 device or generate a sample reading from a plant's page to see values here."
      />
    );
  }

  return (
    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
      {METRIC_DEFS.map((item) => {
        const Icon = METRIC_ICONS[item.key];
        const value = reading[item.key];
        const ok = inRange(value, threshold, item);
        const low = threshold?.[item.min];
        const high = threshold?.[item.max];
        const scaleMax = item.key === "light_intensity" ? Math.max(high || 0, value || 0, 1) : 100;
        return (
          <Card key={item.key} className="p-4">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
                {item.label}
              </span>
              <Icon className="h-4 w-4 text-muted-foreground" />
            </div>
            <p className="mt-2 font-heading text-2xl">
              {value === null || value === undefined ? "—" : `${fmtNumber(value)} ${item.unit}`}
            </p>
            {typeof low === "number" && typeof high === "number" ? (
              <>
                <div className="relative mt-3 h-2 rounded-full bg-muted">
                  <div
                    className="absolute inset-y-0 rounded-full bg-sage/50"
                    style={{
                      left: `${Math.min(100, (low / scaleMax) * 100)}%`,
                      width: `${Math.min(100, ((high - low) / scaleMax) * 100)}%`,
                    }}
                  />
                  {value !== null && value !== undefined ? (
                    <div
                      className="absolute top-1/2 h-3.5 w-1 -translate-y-1/2 rounded-full bg-foreground"
                      style={{ left: `calc(${Math.min(100, Math.max(0, (value / scaleMax) * 100))}% - 2px)` }}
                    />
                  ) : null}
                </div>
                <p className="mt-2 text-xs text-muted-foreground">
                  Range {fmtNumber(low)}–{fmtNumber(high)} {item.unit}
                  {ok === false ? " · outside range" : ok ? " · in range" : ""}
                </p>
              </>
            ) : (
              <p className="mt-3 text-xs text-muted-foreground">No species range configured.</p>
            )}
          </Card>
        );
      })}
    </div>
  );
}