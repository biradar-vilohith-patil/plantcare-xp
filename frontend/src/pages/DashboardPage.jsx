import { useState } from "react";
import { Link } from "react-router-dom";
import { useApi, usePolling } from "../lib/hooks";
import { InlineMessage, SectionHeader, Skeleton } from "../components/ui";
import Hero from "../components/Hero";
import Reveal from "../components/Reveal";
import DailyRitual from "../components/DailyRitual";
import RecentCareCard from "../components/RecentCareCard";
import LiveSensors from "../components/LiveSensors";
import PlantStrip from "../components/PlantStrip";
import HealthFocus from "../components/HealthFocus";
import AssistantCard from "../components/AssistantCard";
import { careVitality } from "../lib/gamification";
import { STATUS_STRIP } from "../lib/labels";
import { formatDateTime } from "../lib/format";

function DashboardSkeleton() {
  return (
    <div className="space-y-4">
      <Skeleton className="h-64 w-full rounded-3xl" />
      <Skeleton className="h-72 w-full rounded-3xl" />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Skeleton className="h-28" />
        <Skeleton className="h-28" />
        <Skeleton className="h-28" />
        <Skeleton className="h-28" />
      </div>
      <Skeleton className="h-48 w-full" />
    </div>
  );
}

function StatusCard({ strip, latest }) {
  return (
    <div className="pc-panel flex flex-wrap items-center justify-between gap-3 border-emerald-100 bg-emerald-50/60 p-4">
      <div>
        <p className="text-sm font-semibold">{strip.label}</p>
        <p className="text-xs text-muted-foreground">{strip.detail}</p>
        {latest ? (
          <p className="mt-1 text-xs text-muted-foreground">
            Latest reading {formatDateTime(latest.recorded_at)} · {latest.plant_name || "—"} · source:{" "}
            {latest.source === "sample" ? "sample" : "device"}
          </p>
        ) : null}
      </div>
      <Link
        to="/setup"
        className="inline-flex h-9 items-center rounded-lg border border-input bg-card px-4 text-sm font-medium hover:bg-accent"
      >
        Device setup
      </Link>
    </div>
  );
}

export default function DashboardPage() {
  const { data, loading, error, reload } = useApi("/api/dashboard");
  const [notice, setNotice] = useState(null);
  usePolling(reload, 30000);

  if (loading && !data) return <DashboardSkeleton />;
  if (error && !data) return <InlineMessage tone="error">{error}</InlineMessage>;
  if (!data) return null;

  const {
    status,
    plants = [],
    latest_reading: latest,
    threshold,
    alerts = [],
    activities = [],
    progress,
    active_model: model,
    predictions = [],
  } = data;
  const strip = STATUS_STRIP[status] || STATUS_STRIP.awaiting;

  // API fields are snake_case; the dashboard components use the camelCase names.
  const prog = progress ? { ...progress, totalXp: progress.total_xp ?? 0, toNext: progress.to_next ?? 0 } : null;

  // How well each plant's care routine is kept up, from its newest care log.
  const careByPlant = {};
  for (const activity of activities) {
    if (activity.plant_id && !(activity.plant_id in careByPlant)) {
      careByPlant[activity.plant_id] = careVitality(activity.completed_at);
    }
  }

  function handleLogged(result) {
    if (result?.message) setNotice(result.message);
    reload();
  }

  return (
    <div className="space-y-8">
      <Hero plants={plants} progress={prog} careByPlant={careByPlant} statusLabel={strip.label} />

      {notice ? <InlineMessage tone="success">{notice}</InlineMessage> : null}

      <DailyRitual
        plants={plants}
        activities={activities}
        progress={prog}
        alerts={alerts}
        onCareLogged={handleLogged}
      />

      <Reveal>
        <PlantStrip plants={plants} />
      </Reveal>

      <Reveal>
        <section>
          <SectionHeader
            title="Live sensor overview"
            description="The newest reading, with the range configured for that plant's species drawn on each bar."
          />
          <StatusCard strip={strip} latest={latest} />
          <div className="mt-4">
            <LiveSensors reading={latest} threshold={threshold} />
          </div>
        </section>
      </Reveal>

      <div className="grid gap-6 lg:grid-cols-[1.15fr_0.85fr]">
        <Reveal>
          <HealthFocus plants={plants} alerts={alerts} />
        </Reveal>
        <Reveal delay={0.08}>
          <RecentCareCard activities={activities} />
        </Reveal>
      </div>

      <Reveal>
        <AssistantCard model={model} predictions={predictions} />
      </Reveal>
    </div>
  );
}