import { Trophy } from "lucide-react";
import { useApi } from "../lib/hooks";
import { formatDateTime } from "../lib/format";
import { Badge, Card, InlineMessage, Progress, SectionHeader, Skeleton } from "../components/ui";

export default function AchievementsPage() {
  const { data, loading, error } = useApi("/api/progress");

  if (loading && !data) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-32 w-full" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }
  if (error && !data) return <InlineMessage tone="error">{error}</InlineMessage>;
  if (!data) return null;

  const achievements = data.achievements || [];
  const earnedCount = achievements.filter((item) => item.earned).length;
  const stats = data.stats || {};

  return (
    <div className="space-y-8">
      <div>
        <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-muted-foreground">Progress</p>
        <h1 className="font-heading text-3xl">Achievements</h1>
        <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
          XP is awarded by the backend only, once per care task per plant per day. Achievements unlock automatically as
          you care for your garden.
        </p>
      </div>

      <Card className="grid gap-6 md:grid-cols-[1.2fr_1fr] md:items-center">
        <div>
          <div className="flex items-end justify-between">
            <div>
              <p className="font-heading text-4xl">Level {data.level}</p>
              <p className="text-xs text-muted-foreground">
                {data.total_xp} XP earned
                {data.next ? ` · ${data.to_next} XP to level ${data.level + 1}` : " · top level reached"}
              </p>
            </div>
            <p className="text-sm font-medium">{data.streak}-day care streak</p>
          </div>
          <Progress value={data.progress} className="mt-3" />
        </div>
        <div className="grid grid-cols-2 gap-3 text-xs sm:grid-cols-3">
          {[
            ["Plants", stats.total],
            ["Healthy", stats.healthy],
            ["Activities", data.activity_count],
            ["Waterings", data.watering_count],
            ["Alerts raised", data.alert_count],
            ["Unlocked", `${earnedCount}/${achievements.length}`],
          ].map(([label, value]) => (
            <div key={label} className="rounded-lg bg-secondary/60 p-3">
              <p className="text-muted-foreground">{label}</p>
              <p className="font-heading text-lg">{value ?? 0}</p>
            </div>
          ))}
        </div>
      </Card>

      <div>
        <SectionHeader eyebrow="Milestones" title={`${earnedCount} of ${achievements.length} unlocked`} />
        {achievements.length ? (
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {achievements.map((achievement) => (
              <Card
                key={achievement.id}
                className={`flex items-start gap-3 ${achievement.earned ? "" : "opacity-70"}`}
              >
                <span
                  className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
                    achievement.earned ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground"
                  }`}
                >
                  <Trophy className="h-5 w-5" />
                </span>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="font-medium">{achievement.name}</p>
                    <Badge tone={achievement.earned ? "healthy" : "unknown"}>
                      {achievement.earned ? "Earned" : "Locked"}
                    </Badge>
                  </div>
                  <p className="mt-1 text-xs text-muted-foreground">{achievement.description}</p>
                  <p className="mt-1 text-[11px] text-muted-foreground">
                    {achievement.earned && achievement.earned_at
                      ? `Earned ${formatDateTime(achievement.earned_at)}`
                      : `Requirement: ${achievement.criteria}`}
                  </p>
                </div>
              </Card>
            ))}
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">
            No achievements are seeded yet. Apply supabase/seed.sql to load the default milestones.
          </p>
        )}
      </div>
    </div>
  );
}