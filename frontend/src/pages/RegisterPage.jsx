import { useState } from "react";
import { Link } from "react-router-dom";
import { Leaf } from "lucide-react";
import { useAuth } from "../lib/auth";
import { Button, Field, InlineMessage, Input } from "../components/ui";

export default function RegisterPage() {
  const { signUp, resendVerification } = useAuth();
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);

  async function submit(event) {
    event.preventDefault();
    setError("");
    if (password.length < 8) {
      setError("Use a password of at least 8 characters.");
      return;
    }
    setBusy(true);
    try {
      const { data, error: authError } = await signUp(email.trim(), password, fullName.trim());
      if (authError) {
        setError(authError.message || "Registration failed.");
        return;
      }
      if (!data?.session) {
        setDone(true);
      } else {
        setDone(true);
      }
    } catch (err) {
      setError(err?.message || "Registration failed.");
    } finally {
      setBusy(false);
    }
  }

  async function resend() {
    const { error: authError } = await resendVerification(email.trim());
    setError(authError ? authError.message : "");
    if (!authError) setError("");
  }

  return (
    <div className="pc-hero flex min-h-screen items-center justify-center px-5 py-12">
      <div className="w-full max-w-md">
        <div className="mb-8 text-center">
          <span className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-white/10">
            <Leaf className="h-6 w-6 text-hero-foreground" />
          </span>
          <h1 className="font-heading text-4xl font-medium text-hero-foreground">PlantCareXP</h1>
        </div>

        <div className="rounded-3xl border border-white/10 bg-ivory p-7 shadow-soft">
          {done ? (
            <div className="space-y-4">
              <h2 className="font-heading text-2xl">Check your inbox</h2>
              <p className="text-sm text-muted-foreground">
                We sent a verification link to <span className="font-medium text-foreground">{email}</span>. Confirm it,
                then sign in.
              </p>
              <InlineMessage>{error}</InlineMessage>
              <div className="flex flex-wrap gap-3">
                <Button type="button" variant="outline" onClick={resend}>
                  Resend email
                </Button>
                <Link to="/login">
                  <Button type="button">Go to sign in</Button>
                </Link>
              </div>
            </div>
          ) : (
            <>
              <h2 className="font-heading text-2xl">Create your account</h2>
              <p className="mt-1 text-sm text-muted-foreground">Start understanding your plants.</p>
              <form onSubmit={submit} className="mt-6 space-y-4" noValidate>
                <Field label="Full name">
                  <Input value={fullName} onChange={(event) => setFullName(event.target.value)} autoComplete="name" placeholder="Jane Doe" />
                </Field>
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
                <Field label="Password" hint="At least 8 characters.">
                  <Input
                    type="password"
                    required
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                    autoComplete="new-password"
                    placeholder="Choose a password"
                  />
                </Field>
                <InlineMessage>{error}</InlineMessage>
                <Button type="submit" size="lg" className="w-full" disabled={busy}>
                  {busy ? "Creating account…" : "Create account"}
                </Button>
              </form>
              <p className="mt-6 text-sm text-muted-foreground">
                Already have an account?{" "}
                <Link to="/login" className="font-medium text-primary underline-offset-4 hover:underline">
                  Sign in
                </Link>
              </p>
            </>
          )}
        </div>
      </div>
    </div>
  );
}