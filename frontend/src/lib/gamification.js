/** Care-routine helpers: daily bonus, day keys, plant growth from XP and care vitality. */

/** Bonus XP awarded once per day when every plant in the garden has been cared for. */
export const DAILY_BONUS_XP = 15;

/** Local calendar day key, yyyy-mm-dd (the day the gardener experiences). */
export function localDayKey(value = new Date()) {
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) return "";
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

/** 0..1 growth of the hero plant: six levels of care reach full growth. */
export function growthFromXp(progress) {
  if (!progress) return 0;
  const level = Number(progress.level) || 1;
  const frac = Math.max(0, Math.min(1, (Number(progress.progress) || 0) / 100));
  return Math.max(0, Math.min(1, (level - 1 + frac) / 6));
}

export const GROWTH_STAGES = [
  { at: 0, label: "Seedling" },
  { at: 0.18, label: "Sprout" },
  { at: 0.36, label: "Young plant" },
  { at: 0.55, label: "Growing strong" },
  { at: 0.75, label: "Established" },
  { at: 0.92, label: "Thriving" },
];

export function growthStage(growth = 0) {
  const g = Math.max(0, Math.min(1, growth));
  let index = 0;
  GROWTH_STAGES.forEach((stage, i) => {
    if (g >= stage.at) index = i;
  });
  const current = GROWTH_STAGES[index];
  const next = GROWTH_STAGES[index + 1] || null;
  return {
    index,
    label: current.label,
    next: next ? { label: next.label, at: next.at } : null,
    toNext: next ? Math.round(((g - current.at) / (next.at - current.at)) * 100) : 100,
  };
}

/** 0..1 how well a plant's care routine is being kept up, from its last care log. */
export function careVitality(lastCareAt) {
  if (!lastCareAt) return 0.35;
  const days = (Date.now() - new Date(lastCareAt).getTime()) / 86400000;
  if (!Number.isFinite(days)) return 0.35;
  return Math.max(0.25, Math.min(1, 1 - Math.max(0, days - 1) / 9));
}