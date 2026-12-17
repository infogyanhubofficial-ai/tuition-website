"use client";

import { useState, type FormEvent } from "react";
import { AlertCircle, Lock, Loader2 } from "lucide-react";
import { unlockCommand } from "@/lib/command-session";
import { Logo } from "@/components/ui/learning-ui";

export default function RegistrarLoginPage() {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();

    if (loading) return;

    setLoading(true);
    setError("");

    try {
      const success = await unlockCommand(username, password);

      if (!success) {
        setError("Unable to sign in. Check your username and password.");
        return;
      }

      setPassword("");

      window.location.replace("/gh-command");
    } catch (err) {
      if (err instanceof Error && err.message === "REGISTRAR_RATE_LIMIT") {
        setError("Too many login attempts. Please try again in 10 minutes.");
      } else {
        setError("Service temporarily unavailable. Please try again.");
      }
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-dvh bg-[#EFF4FA] flex items-start sm:items-center justify-center overflow-y-auto px-4 py-8 sm:py-12">
      <section
        aria-labelledby="registrar-portal-heading"
        className="w-full max-w-md rounded-2xl border border-[#DCE3ED] bg-white p-6 sm:p-8 shadow-sm"
      >
        <div className="mb-6 pb-5 border-b border-[#EEF2F7] space-y-3">
          <div className="flex items-center justify-between gap-2">
            <Logo compact />
            <span className="inline-flex items-center gap-1.5 rounded-md bg-[#EEF4FD] border border-[#DCE3ED] px-2.5 py-1 text-xs font-semibold text-[#12326B]">
              <Lock className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Staff sign-in</span>
            </span>
          </div>

          <div>
            <h1 id="registrar-portal-heading" className="text-2xl font-bold text-[#111827] tracking-tight">
              Registrar Portal
            </h1>
            <p className="mt-1 text-sm text-[#5B6472]">
              Staff sign-in for GyanHub management workspaces.
            </p>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label htmlFor="registrar-username" className="mb-1.5 block text-sm font-semibold text-[#111827]">
              Username
            </label>

            <input
              id="registrar-username"
              type="text"
              autoComplete="username"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              required
              disabled={loading}
              aria-invalid={Boolean(error)}
              aria-describedby={error ? "registrar-login-error" : undefined}
              className="w-full min-h-[48px] rounded-lg border border-[#CBD5E1] bg-white px-4 py-3 text-base text-[#111827] placeholder:text-[#9CA3AF] transition-colors hover:border-[#94A3B8] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#12326B] focus-visible:ring-offset-2 disabled:bg-[#F7F9FC] disabled:text-[#5B6472]"
              placeholder="Staff username"
            />
          </div>

          <div>
            <label htmlFor="registrar-password" className="mb-1.5 block text-sm font-semibold text-[#111827]">
              Password
            </label>

            <input
              id="registrar-password"
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              disabled={loading}
              aria-invalid={Boolean(error)}
              aria-describedby={error ? "registrar-login-error" : undefined}
              className="w-full min-h-[48px] rounded-lg border border-[#CBD5E1] bg-white px-4 py-3 text-base text-[#111827] placeholder:text-[#9CA3AF] transition-colors hover:border-[#94A3B8] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#12326B] focus-visible:ring-offset-2 disabled:bg-[#F7F9FC] disabled:text-[#5B6472]"
              placeholder="Password"
            />
          </div>

          <div className="min-h-[20px]">
            {error && (
              <div
                id="registrar-login-error"
                role="alert"
                className="flex items-start gap-2 rounded-lg border border-[#FECACA] bg-[#FEF2F2] p-3 text-sm font-medium text-[#991B1B]"
              >
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                <span>{error}</span>
              </div>
            )}
          </div>

          <button
            type="submit"
            disabled={loading}
            className="flex w-full min-h-[48px] items-center justify-center gap-2 rounded-lg bg-[#12326B] px-5 py-3 text-base font-semibold text-white transition-colors hover:bg-[#0C2350] disabled:bg-[#475569] disabled:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#12326B] focus-visible:ring-offset-2"
          >
            <span className="w-4 h-4 inline-flex items-center justify-center shrink-0" aria-hidden="true">
              {loading ? <Loader2 size={18} className="animate-spin" /> : <Lock size={16} />}
            </span>
            <span>{loading ? "Signing in…" : "Sign in"}</span>
          </button>
        </form>

        <p className="mt-6 pt-4 border-t border-[#EEF2F7] text-center text-sm text-[#5B6472]">
          Restricted access. Authorized GyanHub staff only.
        </p>
      </section>
    </div>
  );
}
