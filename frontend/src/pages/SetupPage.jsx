import { useEffect, useState } from "react";
import { Copy, Cpu, KeyRound, Trash2 } from "lucide-react";
import { apiBase, apiDelete, apiPost } from "../lib/api";
import { useApi } from "../lib/hooks";
import { formatDateTime, timeAgo } from "../lib/format";
import {
  Badge,
  Button,
  Card,
  Field,
  InlineMessage,
  Input,
  SectionHeader,
  Select,
  Skeleton,
} from "../components/ui";

export default function SetupPage() {
  const devices = useApi("/api/devices");
  const plants = useApi("/api/plants");
  const [form, setForm] = useState({ plant_id: "", device_name: "", device_id: "" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [created, setCreated] = useState(null);
  const [copied, setCopied] = useState(false);
  const [message, setMessage] = useState(null);

  useEffect(() => {
    if (!form.plant_id && plants.data?.length) {
      setForm((prev) => ({ ...prev, plant_id: plants.data[0].id }));
    }
  }, [plants.data, form.plant_id]);

  async function register(event) {
    event.preventDefault();
    if (!form.plant_id) {
      setError("Add a plant first, then register a device for it.");
      return;
    }
    setBusy(true);
    setError(null);
    setCreated(null);
    setCopied(false);
    setMessage(null);
    try {
      const result = await apiPost("/api/devices", {
        plant_id: form.plant_id,
        device_name: form.device_name.trim() || undefined,
        device_id: form.device_id.trim() || undefined,
      });
      setCreated(result);
      setForm((prev) => ({ ...prev, device_name: "", device_id: "" }));
      await devices.reload();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function removeDevice(deviceId) {
    if (!window.confirm("Delete this device? Its key will stop working immediately.")) return;
    setMessage(null);
    try {
      await apiDelete(`/api/devices/${deviceId}`);
      await devices.reload();
      setMessage("Device deleted.");
    } catch (err) {
      setMessage(err.message);
    }
  }

  async function copyKey() {
    if (!created?.api_key) return;
    try {
      await navigator.clipboard.writeText(created.api_key);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  }

  const payloadExample = `{
  "device_id": "${created?.device?.device_id || "plantcare_001"}",
  "plant_id": "${created?.device?.plant_id || form.plant_id || "<plant-uuid>"}",
  "soil_moisture": 42.5,
  "temperature": 22.1,
  "humidity": 58.0,
  "light_intensity": 820,
  "timestamp": "${new Date().toISOString()}"
}`;

  return (
    <div className="space-y-8">
      <div>
        <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-muted-foreground">Hardware</p>
        <h1 className="font-heading text-3xl">Setup & docs</h1>
        <p className="mt-1 max-w-3xl text-sm text-muted-foreground">
          Register an ESP32-C3 node for a plant, flash the firmware in <code className="font-mono text-xs">iot/esp32_c3/plantcare_firmware.ino</code>,
          and readings will flow through the FastAPI backend to your dashboard.
        </p>
      </div>

      <Card>
        <SectionHeader
          eyebrow="Register"
          title="Add a device"
          description="The device key is shown once. Only its SHA-256 hash is stored."
        />
        {!plants.data?.length ? (
          <p className="text-sm text-muted-foreground">Add a plant first, then register a device for it.</p>
        ) : (
          <form className="space-y-4" onSubmit={register}>
            <div className="grid gap-3 sm:grid-cols-3">
              <Field label="Plant">
                <Select value={form.plant_id} onChange={(event) => setForm((prev) => ({ ...prev, plant_id: event.target.value }))}>
                  {plants.data.map((plant) => (
                    <option key={plant.id} value={plant.id}>
                      {plant.name}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Device name (optional)">
                <Input
                  value={form.device_name}
                  onChange={(event) => setForm((prev) => ({ ...prev, device_name: event.target.value }))}
                  placeholder="e.g. Window node"
                  maxLength={120}
                />
              </Field>
              <Field label="Device ID (optional)" hint="Letters, digits, _ and - only. Generated if left blank.">
                <Input
                  value={form.device_id}
                  onChange={(event) => setForm((prev) => ({ ...prev, device_id: event.target.value }))}
                  placeholder="e.g. plantcare_001"
                  maxLength={64}
                />
              </Field>
            </div>
            {error ? <InlineMessage tone="error">{error}</InlineMessage> : null}
            <Button type="submit" disabled={busy}>
              <KeyRound className="h-4 w-4" /> {busy ? "Registering…" : "Register device"}
            </Button>
          </form>
        )}

        {created ? (
          <div className="mt-5 space-y-3 rounded-xl border border-amber-200 bg-amber-50 p-4">
            <p className="text-sm font-semibold text-amber-900">Copy this device key now — it is shown once.</p>
            <div className="flex flex-wrap items-center gap-2">
              <code className="break-all rounded-lg bg-card px-3 py-2 font-mono text-xs">{created.api_key}</code>
              <Button size="sm" variant="outline" onClick={copyKey}>
                <Copy className="h-3.5 w-3.5" /> {copied ? "Copied" : "Copy"}
              </Button>
            </div>
            <p className="text-xs text-amber-900">
              Device ID <span className="font-mono">{created.device.device_id}</span> · Plant ID{" "}
              <span className="font-mono">{created.device.plant_id}</span>. Put the key in the firmware as DEVICE_KEY and
              send it in the <span className="font-mono">X-Device-Key</span> header.
            </p>
          </div>
        ) : null}
      </Card>

      <div>
        <SectionHeader eyebrow="Registered" title="Devices" />
        <Card className="space-y-3">
          {message ? <InlineMessage tone="info">{message}</InlineMessage> : null}
          {devices.loading && !devices.data ? (
            <Skeleton className="h-24 w-full" />
          ) : devices.data?.length ? (
            devices.data.map((device) => (
              <div key={device.id} className="flex flex-wrap items-start justify-between gap-3 rounded-xl border border-border p-4">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="font-medium">{device.device_name || device.device_id}</p>
                    <Badge tone={device.status === "active" ? "healthy" : "unknown"}>{device.status}</Badge>
                  </div>
                  <p className="mt-1 text-xs text-muted-foreground">
                    <span className="font-mono">{device.device_id}</span> · key prefix {device.key_prefix || "—"} ·{" "}
                    {device.plant_name || "No plant assigned"} ·{" "}
                    {device.last_seen_at ? `last seen ${timeAgo(device.last_seen_at)} (${formatDateTime(device.last_seen_at)})` : "never seen"}
                  </p>
                  {device.last_error ? (
                    <p className="mt-1 text-xs text-red-600">
                      Last rejected payload ({device.last_error_at ? timeAgo(device.last_error_at) : "unknown time"}): {device.last_error}
                    </p>
                  ) : null}
                </div>
                <Button size="sm" variant="ghost" className="text-destructive" onClick={() => removeDevice(device.id)}>
                  <Trash2 className="h-3.5 w-3.5" /> Delete
                </Button>
              </div>
            ))
          ) : (
            <p className="text-sm text-muted-foreground">No devices registered yet.</p>
          )}
        </Card>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card className="space-y-3">
          <SectionHeader eyebrow="API" title="Device endpoint" />
          <pre className="overflow-x-auto rounded-lg bg-secondary/60 p-3 text-xs">{`POST ${apiBase}/api/iot/readings
Content-Type: application/json
X-Device-Key: <device key>`}</pre>
          <pre className="overflow-x-auto rounded-lg bg-secondary/60 p-3 text-xs">{payloadExample}</pre>
          <ul className="list-disc space-y-1 pl-5 text-xs text-muted-foreground">
            <li>Ranges: soil moisture 0–100 %, temperature −40–85 °C, humidity 0–100 %, light 0–200000 lx.</li>
            <li>Timestamp must be ISO 8601, not more than 5 minutes in the future or older than 30 days.</li>
            <li>Responses: 201 stored · 200 duplicate payload · 401 bad key · 403 inactive device · 404 unknown plant · 409 conflicting reading · 422 validation.</li>
            <li>After storing, the backend scores plant health, updates alerts and runs the active ML model if one exists.</li>
          </ul>
        </Card>

        <Card className="space-y-3">
          <SectionHeader eyebrow="Firmware" title="ESP32-C3 node" />
          <p className="text-sm text-muted-foreground">
            Open <span className="font-mono text-xs">iot/esp32_c3/plantcare_firmware.ino</span> in the Arduino IDE, install
            the Adafruit BME280, Adafruit Unified Sensor and BH1750 libraries, then set:
          </p>
          <ul className="space-y-1 text-xs">
            <li><span className="font-mono">WIFI_SSID</span> / <span className="font-mono">WIFI_PASSWORD</span> — your 2.4 GHz Wi-Fi</li>
            <li><span className="font-mono">API_URL</span> — <span className="font-mono">{apiBase}/api/iot/readings</span></li>
            <li><span className="font-mono">DEVICE_KEY</span> — the key shown when you registered the device</li>
            <li><span className="font-mono">DEVICE_ID</span> / <span className="font-mono">PLANT_ID</span> — from the registration above</li>
          </ul>
          <p className="flex items-start gap-2 text-xs text-muted-foreground">
            <Cpu className="mt-0.5 h-4 w-4 shrink-0" />
            The sketch uses a capacitive soil probe on GPIO0, BME280 at 0x76 and BH1750 at 0x23 on SDA GPIO4 / SCL GPIO5.
            Check the pinout and calibrate the soil probe for your board before relying on the values.
          </p>
        </Card>
      </div>
    </div>
  );
}