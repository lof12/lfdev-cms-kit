"use client";

import { useState } from "react";
import { Lock, ArrowRight } from "lucide-react";

export default function EditLoginPage() {
  const [password, setPassword] = useState("");
  const [website, setWebsite] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await fetch("/api/lfdev-cms/auth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password, website }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        setError(data.error || "Mot de passe incorrect.");
        setLoading(false);
        return;
      }
      window.location.href = "/";
    } catch {
      setError("Impossible de contacter le serveur.");
      setLoading(false);
    }
  }

  return (
    <div className="flex min-h-[70vh] items-center justify-center bg-[#f4f6f9] px-4 py-12">
      <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-8 shadow-sm">
        <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-[#062462] text-white">
          <Lock className="h-6 w-6" />
        </div>
        <h1 className="mt-4 font-heading text-2xl font-extrabold text-[#062462]">
          Édition - FastEditCMS
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          Connectez-vous pour gérer et modifier le contenu de votre site.
        </p>

        <form onSubmit={handleSubmit} className="mt-6 space-y-4">
          <div>
            <label
              htmlFor="editor-password"
              className="block text-sm font-semibold text-[#071230]"
            >
              Mot de passe
            </label>
            <input
              id="editor-password"
              type="password"
              required
              autoFocus
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Saisissez votre mot de passe"
              className="mt-1.5 w-full rounded-xl border border-slate-300 px-4 py-2.5 text-sm text-[#071230] outline-none transition focus:border-[#2ca5da] focus:ring-2 focus:ring-[#2ca5da]/20"
            />
          </div>

          {/* Champ piège anti-robot (honeypot invisible) */}
          <input
            type="text"
            name="website"
            tabIndex={-1}
            autoComplete="off"
            value={website}
            onChange={(e) => setWebsite(e.target.value)}
            aria-hidden="true"
            className="hidden"
          />

          {error && (
            <p className="rounded-lg bg-red-50 px-3 py-2 text-xs font-semibold text-red-700">
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={loading}
            className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-[#062462] px-4 py-2.5 text-sm font-bold text-white transition hover:bg-[#071230] disabled:opacity-60"
          >
            {loading ? "Connexion..." : "Se connecter"}
            <ArrowRight className="h-4 w-4" />
          </button>
        </form>
      </div>
    </div>
  );
}
