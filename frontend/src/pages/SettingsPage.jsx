import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { LogOut } from "lucide-react";
import { apiPatch } from "../lib/api";
import { useAuth } from "../lib/auth";
import { useApi } from "../lib/hooks";
import {
  Button,
  Card,
  Field,
  InlineMessage,
  Input,
  SectionHeader,
  Select,
  Skeleton,
  Textarea,
  Toggle,
} from "../components/ui";

export default function SettingsPage() {
  const { data, loading, error, reload } = useApi("/api/me");
  const { signOut } = useAuth();
  const navigate = useNavigate();
  const [form, setForm] = useState(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState(null);
  const [formError, setFormError] = useState(null);

  useEffect(() => {
    if (!data) return;
    setForm({
      full_name: data.profile?.full_name || "",
      avatar_url: data.profile?.avatar_url || "",
      garden_name: data.settings?.garden_name || "",
      bio: data.settings?.bio || "",
      notify_alerts: data.settings?.notify_alerts ?? true,
      notify_email: data.settings?.notify_email ?? false,
      weekly_summary: data.settings?.weekly_summary ?? true,
      appearance: data.settings?.appearance || "light",
      units: data.settings?.units || "metric",
    });
  }, [data]);

  if (loading && !data) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-24 w-full" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }
  if (error && !data) return <InlineMessage tone="error">{error}</InlineMessage>;
  if (!form) return null;

  const setField = (key) => (event) => setForm((prev) => ({ ...prev, [key]: event.target.value }));
  const setToggle = (key) => (value) => setForm((prev) => ({ ...prev, [key]: value }));

  async function save(event) {
    event.preventDefault();
    setBusy(true);
    setFormError(null);
    setMessage(null);
    try {
      await apiPatch("/api/me", form);
      setMessage("Settings saved.");
      await reload();
    } catch (err) {
      setFormError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function handleSignOut() {
    await signOut();
    navigate("/login", { replace: true });
  }

  return (
    <div className="space-y-8">
      <div>
        <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-muted-foreground">Account</p>
        <h1 className="font-heading text-3xl">Settings</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Signed in as {data.user?.email}. Authentication is managed by Supabase Auth.
        </p>
      </div>

      <form className="space-y-6" onSubmit={save}>
        <Card className="space-y-4">
          <SectionHeader eyebrow="Profile" title="Your details" />
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Full name">
              <Input value={form.full_name} onChange={setField("full_name")} maxLength={120} />
            </Field>
            <Field label="Avatar URL (optional)">
              <Input value={form.avatar_url} onChange={setField("avatar_url")} maxLength={1000} placeholder="https://…" />
            </Field>
            <Field label="Garden name">
              <Input value={form.garden_name} onChange={setField("garden_name")} maxLength={120} placeholder="e.g. Balcony greens" />
            </Field>
            <Field label="Units">
              <Select value={form.units} onChange={setField("units")}>
                <option value="metric">Metric (°C, cm)</option>
                <option value="imperial">Imperial (°F, in)</option>
              </Select>
            </Field>
          </div>
          <Field label="Bio">
            <Textarea value={form.bio} onChange={setField("bio")} maxLength={500} placeholder="A few words about your garden" />
          </Field>
        </Card>

        <Card className="space-y-4">
          <SectionHeader eyebrow="Preferences" title="Notifications & appearance" />
          <div className="space-y-3">
            <Toggle checked={form.notify_alerts} onChange={setToggle("notify_alerts")} label="Alert me about plant health warnings" />
            <Toggle checked={form.notify_email} onChange={setToggle("notify_email")} label="Email notifications" />
            <Toggle checked={form.weekly_summary} onChange={setToggle("weekly_summary")} label="Weekly garden summary" />
          </div>
          <p className="text-xs text-muted-foreground">
            These preferences are stored with your account. This backend does not send email or push notifications
            until you configure a mail provider or push service.
          </p>
          <Field label="Appearance" className="max-w-xs">
            <Select value={form.appearance} onChange={setField("appearance")}>
              <option value="light">Light</option>
              <option value="system">Follow system</option>
            </Select>
          </Field>
        </Card>

        {formError ? <InlineMessage tone="error">{formError}</InlineMessage> : null}
        {message ? <InlineMessage tone="success">{message}</InlineMessage> : null}

        <div className="flex flex-wrap items-center justify-between gap-3">
          <Button type="submit" disabled={busy}>
            {busy ? "Saving…" : "Save settings"}
          </Button>
          <Button variant="outline" onClick={handleSignOut}>
            <LogOut className="h-4 w-4" /> Sign out
          </Button>
        </div>
      </form>
    </div>
  );
}