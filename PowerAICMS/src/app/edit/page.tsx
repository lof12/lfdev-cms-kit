"use client";

import { useState } from "react";
import { Lock, ArrowRight, Eye, EyeOff, ShieldCheck } from "lucide-react";

interface PowChallenge {
  salt: string;
  expiresAt: number;
  difficulty: number;
  signature: string;
}

interface PowSolution extends PowChallenge {
  nonce: string;
}

async function solvePowChallenge(challenge: PowChallenge): Promise<PowSolution> {
  const encoder = new TextEncoder();
  const prefix = "0".repeat(challenge.difficulty);
  for (let nonce = 0; nonce < 2_000_000; nonce++) {
    const data = encoder.encode(`${challenge.salt}:${nonce}`);
    const digest = await crypto.subtle.digest("SHA-256", data);
    const bytes = new Uint8Array(digest);
    let hexPrefix = "";
    const neededBytes = Math.ceil(challenge.difficulty / 2);
    for (let i = 0; i < neededBytes; i++) {
      hexPrefix += bytes[i].toString(16).padStart(2, "0");
    }
    if (hexPrefix.startsWith(prefix)) {
      return { ...challenge, nonce: String(nonce) };
    }
  }
  throw new Error("Impossible de résoudre le challenge anti-bot.");
}

export default function EditLoginPage() {
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [website, setWebsite] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const chRes = await fetch("/api/powerai-cms/auth", { cache: "no-store" });
      if (!chRes.ok) {
        const chErr = (await chRes.json().catch(() => ({}))) as { error?: string };
        setError(chErr.error || "Impossible d'initialiser la vérification anti-bot.");
        setLoading(false);
        return;
      }
      const challenge = (await chRes.json()) as PowChallenge;
      const pow = await solvePowChallenge(challenge);

      const res = await fetch("/api/powerai-cms/auth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password, website, pow }),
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
    <div className="flex min-h-screen flex-col items-center justify-center bg-gradient-to-br from-slate-50 via-[#f4f6f9] to-slate-100 px-4 py-12">
      <div className="w-full max-w-md rounded-2xl border border-slate-200/80 bg-white p-8 shadow-xl shadow-slate-900/5 sm:p-10">
        <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-[#062462] text-white shadow-md shadow-[#062462]/20">
          <Lock className="h-5 w-5" />
        </div>

        <h1 className="mt-5 font-heading text-2xl font-extrabold tracking-tight text-[#062462]">
          Espace Édition - PowerAICMS
        </h1>
        <p className="mt-1.5 text-sm leading-relaxed text-slate-600">
          Connectez-vous pour gérer et publier instantanément le contenu de
          votre site.
        </p>

        <form onSubmit={handleSubmit} className="mt-7 space-y-5">
          <div>
            <label
              htmlFor="editor-password"
              className="block text-sm font-semibold text-[#071230]"
            >
              Mot de passe
            </label>
            <div className="relative mt-1.5">
              <input
                id="editor-password"
                type={showPassword ? "text" : "password"}
                required
                autoFocus
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Saisissez votre mot de passe"
                className="w-full rounded-xl border border-slate-300 bg-slate-50/50 py-2.5 pl-4 pr-11 text-sm text-[#071230] outline-none transition placeholder:text-slate-400 focus:border-[#2ca5da] focus:bg-white focus:ring-2 focus:ring-[#2ca5da]/20"
              />
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                aria-label={
                  showPassword
                    ? "Masquer le mot de passe"
                    : "Afficher le mot de passe"
                }
                className="absolute right-2.5 top-1/2 -translate-y-1/2 cursor-pointer rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-600"
              >
                {showPassword ? (
                  <EyeOff className="h-4 w-4" />
                ) : (
                  <Eye className="h-4 w-4" />
                )}
              </button>
            </div>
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
            <p className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-semibold text-red-700">
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={loading}
            className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-[#062462] px-4 py-3 text-sm font-bold text-white shadow-sm transition hover:bg-[#071230] active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-60"
          >
            {loading ? "Connexion..." : "Se connecter"}
            <ArrowRight className="h-4 w-4" />
          </button>
        </form>

        <div className="mt-7 flex items-center justify-center gap-1.5 border-t border-slate-100 pt-5 text-xs text-slate-400">
          <ShieldCheck className="h-3.5 w-3.5" />
          <span>Session sécurisée · Expiration 4h · Supabase + Anti-bot SHA-256</span>
        </div>
      </div>
    </div>
  );
}
