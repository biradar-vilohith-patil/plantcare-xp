import { useEffect, useState } from "react";
import { UserRound } from "lucide-react";
import { apiGet, apiPatch } from "../lib/api";
import { useAuth } from "../lib/auth";
import { useApi } from "../lib/hooks";
import { Button, Field, InlineMessage, Input, SectionHeader, Skeleton, Textarea } from "../components/ui";

export default function ProfilePage() {
  const { user } = useAuth();
  const { data, loading, error, reload } = useApi("/api/me");
  const [fullName, setFullName] = useState("");
  const [gardenName, setGardenName] = useState("");
  const [bio, setBio] = useState("");
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState("");
  const [saveError, setSaveError] = useState("");

  useEffect(() => {
    if (!data) return;
    setFullName(data.profile?.full_name || "");
    setGardenName(data.settings?.garden_name || "");
    setBio(data.settings?.bio || "");
  }, [data]);

  async function save(event) {
    event.preventDefault();
    setBusy(true);
    setSaved("");
    setSaveError("");
    try {
      await apiPatch("/api/me", { full_name: fullName.trim(), garden_name: gardenName.trim(), bio: bio.trim() });
      await reload();
      setSaved("Profile saved.");
    } catch (err) {
      setSaveError(err?.message || "Could not save the profile.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <SectionHeader
        eyebrow="Profile"
        title="Your gardener profile"
        description="Shown in the app and stored in your Supabase profile row. Only you can read or change it."
      />

      {loading ? (
        <Skeleton className="h-64" />
      ) : (
        <form onSubmit={save} className="pc-panel space-y-5 p-6">
          <div className="flex items-center gap-4">
            <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-secondary text-primary">
              <UserRound className="h-6 w-6" />
            </span>
            <div>
              <p className="font-heading text-xl">{fullName || user?.email?.split("@")[0] || "Gardener"}</p>
              <p className="text-sm text-muted-foreground">{data?.user?.email || user?.email}</p>
            </div>
          </div>

          <Field label="Full name">
            <Input value={fullName} onChange={(event) => setFullName(event.target.value)} maxLength={120} />
          </Field>
          <Field label="Garden name" hint="A label for your collection, e.g. 'Balcony greens'.">
            <Input value={gardenName} onChange={(event) => setGardenName(event.target.value)} maxLength={120} />
          </Field>
          <Field label="About your garden">
            <Textarea value={bio} onChange={(event) => setBio(event.target.value)} maxLength={500} />
          </Field>

          <InlineMessage>{error || saveError}</InlineMessage>
          {saved ? <InlineMessage tone="success">{saved}</InlineMessage> : null}

          <div className="flex justify-end">
            <Button type="submit" disabled={busy}>
              {busy ? "Saving…" : "Save profile"}
            </Button>
          </div>
        </form>
      )}
    </div>
  );
}