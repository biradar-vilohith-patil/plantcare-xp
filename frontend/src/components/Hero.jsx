import { lazy, Suspense, useState } from "react";
import { Link } from "react-router-dom";
import { motion, useReducedMotion } from "framer-motion";
import { ArrowRight, Leaf, Sparkles } from "lucide-react";
import { useAuth } from "../lib/auth";
import { STATUS_LABELS } from "../lib/labels";
import { growthFromXp, growthStage } from "../lib/gamification";

const Plant3D = lazy(() => import("./Plant3D"));

function PlantFallback() {
  return (
    <div className="flex h-full w-full items-center justify-center">
      <Leaf className="h-24 w-24 animate-pulse text-sage/60" />
    </div>
  );
}

function greeting() {
  const hour = new Date().getHours();
  if (hour < 12) return "Good morning";
  if (hour < 18) return "Good afternoon";
  return "Good evening";
}

/** Hero: PlantCareXP title, greeting, collection summary and the growing 3D plant. */
export default function Hero({ plants = [], progress = null, careByPlant = {}, statusLabel }) {
  const { user } = useAuth();
  const reduce = useReducedMotion();
  const [selectedId, setSelectedId] = useState(null);

  const selected = plants.find((plant) => plant.id === selectedId) || plants[0] || null;
  const health = selected?.health_status || "unknown";
  const fullName = user?.user_metadata?.full_name || "";
  const firstName = fullName.split(" ")[0] || (user?.email ? user.email.split("@")[0] : "");

  // The hero plant grows with the gardener's XP and droops when care lapses.
  const growth = growthFromXp(progress);
  const stage = growthStage(growth);
  const care = selected ? careByPlant[selected.id] ?? 0.35 : 0.85;

  const total = plants.length;
  const healthy = plants.filter((plant) => plant.health_status === "healthy").length;
  const attention = plants.filter((plant) => ["warning", "critical"].includes(plant.health_status)).length;
  const summary = total
    ? `${total} plant${total === 1 ? "" : "s"} monitored · ${healthy} healthy · ${attention} needing attention.`
    : "Understand your plants. Predict their needs. Grow with confidence.";

  const rise = (delay = 0) => ({
    initial: reduce ? false : { opacity: 0, y: 24 },
    animate: { opacity: 1, y: 0 },
    transition: { duration: 0.85, delay, ease: [0.22, 0.61, 0.36, 1] },
  });

  return (
    <section className="pc-hero relative overflow-hidden rounded-[2rem] shadow-soft">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 opacity-[0.07]"
        style={{
          backgroundImage:
            "radial-gradient(circle at 20% 20%, #ffffff 1px, transparent 1px), radial-gradient(circle at 80% 60%, #ffffff 1px, transparent 1px)",
          backgroundSize: "38px 38px, 54px 54px",
        }}
      />
      <div className="relative grid gap-8 px-6 py-10 sm:px-10 sm:py-14 lg:grid-cols-[1.05fr_0.95fr] lg:items-center lg:gap-6 lg:px-14 lg:py-16">
        <div className="max-w-2xl">
          <motion.p
            {...rise(0)}
            className="inline-flex items-center gap-2 rounded-full border border-white/20 bg-white/10 px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.2em] text-hero-muted"
          >
            <Leaf className="h-3.5 w-3.5" aria-hidden="true" />
            {greeting()}
            {firstName ? `, ${firstName}` : ""}
          </motion.p>

          <motion.h1
            {...rise(0.08)}
            className="mt-4 font-heading text-[clamp(3rem,7.5vw,5.6rem)] font-medium leading-[0.92] tracking-tight text-hero-foreground"
          >
            PlantCareXP
          </motion.h1>
          <motion.p
            {...rise(0.16)}
            className="mt-3 font-heading text-[clamp(1.4rem,2.4vw,2rem)] italic text-hero-foreground/90"
          >
            Where nature meets intelligence.
          </motion.p>
          <motion.p {...rise(0.24)} className="mt-4 max-w-lg text-[15px] leading-relaxed text-hero-muted sm:text-base">
            {summary}
          </motion.p>

          <motion.div {...rise(0.32)} className="mt-7 flex flex-wrap items-center gap-3">
            <Link
              to="/plants"
              className="inline-flex items-center gap-2 rounded-full bg-ivory px-6 py-3 text-sm font-semibold text-forest-deep shadow-lg transition hover:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage"
            >
              {total ? "Open your garden" : "Add your first plant"}
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
            <Link
              to="/assistant"
              className="inline-flex items-center gap-2 rounded-full border border-white/25 px-6 py-3 text-sm font-medium text-hero-foreground transition hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage"
            >
              <Sparkles className="h-4 w-4" aria-hidden="true" /> Ask the assistant
            </Link>
          </motion.div>

          <motion.div {...rise(0.38)} className="mt-6 flex flex-wrap items-center gap-x-6 gap-y-2 text-xs text-hero-muted">
            <span className="inline-flex items-center gap-2">
              <span className="h-1.5 w-1.5 rounded-full bg-sage" aria-hidden="true" />
              {statusLabel || "Awaiting hardware connection"}
            </span>
            {selected ? (
              <span>
                Showing <span className="text-hero-foreground">{selected.name}</span>
                {selected.species ? ` · ${selected.species}` : ""}
              </span>
            ) : null}
          </motion.div>

          {plants.length > 1 ? (
            <motion.div {...rise(0.44)} className="mt-5 flex flex-wrap gap-2" role="tablist" aria-label="Choose a plant">
              {plants.map((plant) => {
                const active = plant.id === (selected?.id ?? selectedId);
                return (
                  <button
                    key={plant.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setSelectedId(plant.id)}
                    className={`rounded-full border px-3.5 py-1.5 text-xs transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage ${
                      active
                        ? "border-white/60 bg-white/15 text-hero-foreground"
                        : "border-white/15 text-hero-muted hover:bg-white/10"
                    }`}
                  >
                    {plant.name}
                  </button>
                );
              })}
            </motion.div>
          ) : null}

          <motion.dl {...rise(0.5)} className="mt-8 flex flex-wrap gap-x-8 gap-y-3">
            {[
              ["Plants", total],
              ["Healthy", healthy],
              ["XP", progress?.totalXp ?? 0],
              ["Level", progress?.level ?? 1],
            ].map(([label, value]) => (
              <div key={label}>
                <dt className="text-[10.5px] uppercase tracking-[0.14em] text-hero-muted">{label}</dt>
                <dd className="mt-0.5 font-heading text-2xl leading-none text-hero-foreground">{value}</dd>
              </div>
            ))}
          </motion.dl>
        </div>

        <motion.div
          initial={reduce ? false : { opacity: 0, scale: 0.94 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ duration: 1.1, ease: [0.22, 0.61, 0.36, 1], delay: 0.15 }}
          className="relative mx-auto h-[320px] w-full max-w-[520px] sm:h-[400px] lg:h-[480px]"
        >
          <div
            aria-hidden="true"
            className="absolute inset-6 rounded-full blur-3xl"
            style={{ background: "radial-gradient(circle, hsl(var(--sage) / 0.35), transparent 68%)" }}
          />
          <Suspense fallback={<PlantFallback />}>
            <Plant3D health={health} growth={growth} care={care} className="h-full w-full" />
          </Suspense>
          <div className="absolute inset-x-2 bottom-1 mx-auto w-fit max-w-full rounded-2xl border border-white/15 bg-black/30 px-4 py-2 text-center backdrop-blur">
            <p className="inline-flex items-center gap-1.5 text-[11px] uppercase tracking-[0.16em] text-hero-muted">
              <span className="h-1.5 w-1.5 rounded-full bg-sage" aria-hidden="true" />
              {selected ? `${selected.name} · ${STATUS_LABELS[health] || "No data"}` : statusLabel || "Awaiting hardware connection"}
            </p>
            <div className="mt-2 flex items-center justify-center gap-2.5">
              <span className="h-1 w-24 overflow-hidden rounded-full bg-white/15" aria-hidden="true">
                <span className="block h-full rounded-full bg-sage" style={{ width: `${Math.round(growth * 100)}%` }} />
              </span>
              <span className="whitespace-nowrap text-[11px] text-hero-muted">
                {stage.label}
                {stage.next ? ` · ${stage.toNext}% to ${stage.next.label}` : " · fully grown"}
              </span>
            </div>
          </div>
        </motion.div>
      </div>
    </section>
  );
}