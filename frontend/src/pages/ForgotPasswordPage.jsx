import { useState } from "react";
import { Link } from "react-router-dom";
import { Leaf } from "lucide-react";
import { useAuth } from "../lib/auth";
import { Button, Field, InlineMessage, Input } from "../components/ui";

export default function ForgotPasswordPage() {
  const { resetPassword } = useAuth();
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event) {
    event.preventDefault();
    setError("");
    setBusy(true);
    try {
      const { error: authError } = await resetPassword(email.trim());
      if (authError) {
        setError(authError.message || "Could not send the reset email.");
        return;
      }
      setSent(true);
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
        <h1 className="font-heading text-3xl">Reset your password</h1>
        {sent ? (
          <p className="mt-3 text-sm text-muted-foreground">
            If an account exists for <span className="font-medium text-foreground">{email}</span>, a reset link is on its
            way. Open it to choose a new password.
          </p>
        ) : (
          <form onSubmit={submit} className="mt-5 space-y-4" noValidate>
            <Field label="Email">
              <Input
                type="email"
                required
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                autoComplete="email"
                placeholder="you@example.com"
              />
            </Field>
            <InlineMessage>{error}</InlineMessage>
            <Button type="submit" size="lg" className="w-full" disabled={busy}>
              {busy ? "Sending…" : "Send reset link"}
            </Button>
          </form>
        )}
        <p className="mt-6 text-sm">
          <Link to="/login" className="font-medium text-primary underline-offset-4 hover:underline">
            Back to sign in
          </Link>
        </p>
      </div>
    </div>
  );
}