import { Link } from "react-router-dom";
import { SectionHeader } from "./ui";
import { ACTIVITY_LABELS } from "../lib/labels";
import { timeAgo } from "../lib/format";

/** The newest care logs, with the XP each one earned. */
export default function RecentCareCard({ activities = [] }) {
  const recent = activities.slice(0, 5);
  return (
    <section className="pc-panel flex h-full flex-col p-5">
      <SectionHeader
        title="Recent care"
        description="What you have logged lately. XP is awarded on the server."
        action={
          <Link to="/achievements" className="text-[12.5px] font-medium text-primary hover:underline">
            XP history
          </Link>
        }
      />
      <div className="mt-4 flex-1">
        {recent.length ? (
          <ul className="space-y-3">
            {recent.map((activity) => (
              <li key={activity.id} className="flex items-start justify-between gap-3 text-sm">
                <span>
                  <span className="font-medium">{ACTIVITY_LABELS[activity.activity_type] || activity.activity_type}</span> ·{" "}
                  {activity.plant_name || "Garden"}{" "}
                  <span className="text-muted-foreground">· {timeAgo(activity.completed_at)}</span>
                </span>
                <span className="whitespace-nowrap text-muted-foreground">+{activity.xp_awarded || 0} XP</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted-foreground">
            Log watering, inspections or other care to start your care timeline.
          </p>
        )}
      </div>
    </section>
  );
}