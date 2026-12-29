import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

/** Expects readings newest-first; reverses them into chronological order for the chart. */
export default function SensorChart({ readings = [], metricKey, label, unit, color = "#2f7d5b", height = 240 }) {
  const data = [...readings]
    .reverse()
    .map((reading) => ({
      time: new Date(reading.recorded_at).toLocaleString("en-GB", {
        day: "2-digit",
        month: "short",
        hour: "2-digit",
        minute: "2-digit",
        timeZone: "UTC",
      }),
      value: reading[metricKey],
    }))
    .filter((point) => typeof point.value === "number" && Number.isFinite(point.value));

  if (!data.length) {
    return (
      <div className="flex h-48 items-center justify-center text-sm text-muted-foreground">
        No {String(label || metricKey).toLowerCase()} readings yet.
      </div>
    );
  }

  return (
    <div style={{ height }}>
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={data} margin={{ top: 8, right: 12, bottom: 4, left: -12 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
          <XAxis dataKey="time" tick={{ fontSize: 11 }} minTickGap={28} />
          <YAxis tick={{ fontSize: 11 }} width={56} unit={unit} />
          <Tooltip formatter={(value) => [`${value}${unit || ""}`, label || metricKey]} labelStyle={{ fontSize: 12 }} />
          <Line type="monotone" dataKey="value" stroke={color} strokeWidth={2} dot={false} isAnimationActive={false} />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}