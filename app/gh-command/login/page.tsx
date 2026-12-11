"use client";

import { useState, type FormEvent } from "react";
import { Lock, Loader2, ShieldCheck } from "lucide-react";
import { unlockCommand } from "@/lib/command-session";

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
        setError("Unable to sign in. Check your credentials.");
        return;
      }

      setPassword("");

      window.location.replace("/gh-command");
    } catch (err) {
      if (
        err instanceof Error &&
        err.message === "REGISTRAR_RATE_LIMIT"
      ) {
        setError("Too many login attempts. Please try again in 10 minutes.");
      } else {
        setError("Service temporarily unavailable. Please try again.");
      }
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="fixed inset-0 z-[9999] flex items-center justify-center overflow-auto bg-slate-950 p-5">
      <section className="w-full max-w-md rounded-3xl border border-slate-200 bg-white p-8 shadow-2xl">

        <div className="mb-7 text-center">
          <div className="mx-auto mb-5 flex h-16 w-16 items-center justify-center rounded-2xl bg-indigo-600 text-white">
            <ShieldCheck size={32} />
          </div>

          <p className="text-xs font-bold uppercase tracking-widest text-indigo-600">
            GyanHub
          </p>

          <h1 className="mt-2 text-2xl font-bold text-slate-900">
            Registrar Portal
          </h1>

          <p className="mt-2 text-sm text-slate-500">
            Sign in to access your management workspace.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-5">
          <div>
            <label htmlFor="registrar-username" className="mb-2 block text-sm font-semibold text-slate-700">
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
              className="w-full rounded-xl border border-slate-300 px-4 py-3 text-slate-900 outline-none focus:border-indigo-600"
              placeholder="Enter username"
            />
          </div>

          <div>
            <label htmlFor="registrar-password" className="mb-2 block text-sm font-semibold text-slate-700">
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
              className="w-full rounded-xl border border-slate-300 px-4 py-3 text-slate-900 outline-none focus:border-indigo-600"
              placeholder="Enter password"
            />
          </div>

          {error && (
            <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-700">
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={loading}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-3 font-semibold text-white transition hover:bg-indigo-700 disabled:opacity-60"
          >
            {loading ? (
              <Loader2 size={18} className="animate-spin" />
            ) : (
              <Lock size={18} />
            )}

            {loading ? "Signing in..." : "Sign in"}
          </button>
        </form>

        <p className="mt-7 text-center text-xs text-slate-400">
          Restricted access. Authorized personnel only.
        </p>
      </section>
    </main>
  );
}