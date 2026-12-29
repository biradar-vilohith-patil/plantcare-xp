export const METRIC_DEFS = [
  { key: "soil_moisture", label: "Soil moisture", unit: "%", min: "min_soil_moisture", max: "max_soil_moisture", color: "#2f7d5b" },
  { key: "temperature", label: "Temperature", unit: "°C", min: "min_temperature", max: "max_temperature", color: "#c26a3a" },
  { key: "humidity", label: "Humidity", unit: "%", min: "min_humidity", max: "max_humidity", color: "#3f7f9a" },
  { key: "light_intensity", label: "Light intensity", unit: "lx", min: "min_light", max: "max_light", color: "#b08a2e" },
];

export const STATUS_LABELS = {
  healthy: "Healthy",
  warning: "Warning",
  critical: "Critical",
  unknown: "No data",
};

export const STATUS_TONES = {
  healthy: "healthy",
  warning: "warning",
  critical: "critical",
  unknown: "unknown",
};

export const ACTIVITY_OPTIONS = [
  { value: "watering", label: "Watered", xp: 10 },
  { value: "inspection", label: "Inspected plant", xp: 8 },
  { value: "alert_review", label: "Reviewed an alert", xp: 5 },
  { value: "fertilizing", label: "Fertilised", xp: 12 },
  { value: "repotting", label: "Repotted", xp: 15 },
  { value: "pruning", label: "Pruned", xp: 6 },
  { value: "task", label: "Completed a care task", xp: 8 },
];

export const ACTIVITY_LABELS = Object.fromEntries(ACTIVITY_OPTIONS.map((option) => [option.value, option.label]));

export const GROWTH_STAGES = [
  { value: "seedling", label: "Seedling" },
  { value: "vegetative", label: "Vegetative" },
  { value: "mature", label: "Mature" },
  { value: "unknown", label: "Not recorded" },
];

export const GROWTH_STAGE_LABELS = Object.fromEntries(GROWTH_STAGES.map((stage) => [stage.value, stage.label]));

export const DATA_SOURCE_LABELS = {
  device: "Device reading",
  sample: "Sample reading",
};

export const STATUS_STRIP = {
  awaiting: {
    tone: "bg-white/10 text-hero-foreground",
    label: "Awaiting hardware connection",
    detail: "Add a plant, then register an ESP32-C3 device in Setup & Docs. Nothing on this dashboard is simulated unless you generate a sample reading.",
  },
  registered: {
    tone: "bg-white/10 text-hero-foreground",
    label: "Device registered",
    detail: "A device is registered but no reading has arrived yet. Check the firmware's API URL and device key.",
  },
  simulation: {
    tone: "bg-amber-400/20 text-amber-50",
    label: "Simulation mode",
    detail: "The newest reading was generated in-app as a sample. It is stored with source = sample and never presented as a device measurement.",
  },
  live: {
    tone: "bg-emerald-400/20 text-emerald-50",
    label: "Live device data",
    detail: "The newest reading was posted by a registered device.",
  },
};