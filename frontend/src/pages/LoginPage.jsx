import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Leaf } from "lucide-react";
import { useAuth } from "../lib/auth";
import { Button, Field, InlineMessage, Input } from "../components/ui";

export default function LoginPage() {
  const { signIn, signInWithGoogle } = useAuth();
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event) {
    event.preventDefault();
    setError("");
    setBusy(true);
    try {
      const { error: authError } = await signIn(email.trim(), password);
      if (authError) {
        setError(authError.message || "Sign in failed.");
        return;
      }
      navigate("/", { replace: true });
    } catch (err) {
      setError(err?.message || "Sign in failed.");
    } finally {
      setBusy(false);
    }
  }

  async function google() {
    setError("");
    const { error: authError } = await signInWithGoogle();
    if (authError) setError(authError.message || "Google sign-in could not start.");
  }

  return (
    <div className="pc-hero flex min-h-screen items-center justify-center px-5 py-12">
      <div className="w-full max-w-md">
        <div className="mb-8 text-center">
          <span className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-white/10">
            <Leaf className="h-6 w-6 text-hero-foreground" />
          </span>
          <h1 className="font-heading text-4xl font-medium text-hero-foreground">PlantCareXP</h1>
          <p className="mt-2 font-heading text-lg italic text-hero-muted">Where nature meets intelligence.</p>
        </div>

        <div className="rounded-3xl border border-white/10 bg-ivory p-7 shadow-soft">
          <h2 className="font-heading text-2xl">Welcome back</h2>
          <p className="mt-1 text-sm text-muted-foreground">Sign in to your garden.</p>

          <form onSubmit={submit} className="mt-6 space-y-4" noValidate>
            <Field label="Email">
              <Input
                type="email"
                autoComplete="email"
                required
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                placeholder="you@example.com"
              />
            </Field>
            <Field label="Password">
              <Input
                type="password"
                autoComplete="current-password"
                required
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                placeholder="Your password"
              />
            </Field>
            <InlineMessage>{error}</InlineMessage>
            <Button type="submit" size="lg" className="w-full" disabled={busy}>
              {busy ? "Signing in…" : "Sign in"}
            </Button>
          </form>

          <div className="my-5 flex items-center gap-3 text-xs text-muted-foreground">
            <span className="h-px flex-1 bg-border" />
            or
            <span className="h-px flex-1 bg-border" />
          </div>

          <Button type="button" variant="outline" size="lg" className="w-full" onClick={google}>
            Continue with Google
          </Button>

          <div className="mt-6 flex flex-wrap items-center justify-between gap-2 text-sm">
            <Link to="/forgot-password" className="text-muted-foreground underline-offset-4 hover:underline">
              Forgot password?
            </Link>
            <Link to="/register" className="font-medium text-primary underline-offset-4 hover:underline">
              Create an account
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}