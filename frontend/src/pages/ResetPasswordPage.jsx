import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Leaf } from "lucide-react";
import { supabase } from "../lib/supabase";
import { useAuth } from "../lib/auth";
import { Button, Field, InlineMessage, Input } from "../components/ui";

export default function ResetPasswordPage() {
  const { updatePassword, signOut } = useAuth();
  const navigate = useNavigate();
  const [ready, setReady] = useState(false);
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    // Supabase puts the recovery token in the URL; supabase-js turns it into a
    // short-lived session (PASSWORD_RECOVERY) that authorises updateUser.
    const { data: listener } = supabase.auth.onAuthStateChange((event) => {
      if (event === "PASSWORD_RECOVERY" || event === "SIGNED_IN") setReady(true);
    });
    supabase.auth.getSession().then(({ data }) => {
      if (data?.session) setReady(true);
    });
    return () => listener.subscription.unsubscribe();
  }, []);

  async function submit(event) {
    event.preventDefault();
    setError("");
    if (password.length < 8) {
      setError("Use a password of at least 8 characters.");
      return;
    }
    if (password !== confirm) {
      setError("The two passwords do not match.");
      return;
    }
    setBusy(true);
    try {
      const { error: authError } = await updatePassword(password);
      if (authError) {
        setError(authError.message || "Could not update the password.");
        return;
      }
      await signOut();
      navigate("/login", { replace: true });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="pc-hero flex min-h-screen items-center justify-center px-5 py-12">
      <div className="w-full max-w-md rounded-3xl border border-white/10 bg-ivory p-7 shadow-soft">
        <span className="mb-4 flex h-11 w-11 items-center justify-center rounded-2xl bg-secondary">
          <Leaf className="h-5 w-5 text-primary" />
        </span>
        <h1 className="font-heading text-3xl">Choose a new password</h1>
        {!ready ? (
          <p className="mt-3 text-sm text-muted-foreground">
            Open this page from the reset link in your email. If you already did and still see this, request a new link.{" "}
            <Link to="/forgot-password" className="font-medium text-primary underline-offset-4 hover:underline">
              Request a link
            </Link>
          </p>
        ) : (
          <form onSubmit={submit} className="mt-5 space-y-4" noValidate>
            <Field label="New password" hint="At least 8 characters.">
              <Input type="password" value={password} onChange={(event) => setPassword(event.target.value)} autoComplete="new-password" />
            </Field>
            <Field label="Confirm password">
              <Input type="password" value={confirm} onChange={(event) => setConfirm(event.target.value)} autoComplete="new-password" />
            </Field>
            <InlineMessage>{error}</InlineMessage>
            <Button type="submit" size="lg" className="w-full" disabled={busy}>
              {busy ? "Saving…" : "Save password"}
            </Button>
          </form>
        )}
      </div>
    </div>
  );
}