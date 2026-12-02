"use client";

import { useActionState } from "react";
import { login } from "./actions";
import { BTN, INPUT } from "@/components/ui";

export default function LoginPage() {
  const [state, formAction, pending] = useActionState(login, undefined);

  return (
    <main className="grid min-h-screen place-items-center bg-canvas px-5">
      <div className="w-full max-w-sm rounded-card border border-line bg-surface p-8 shadow-card">
        <div className="mb-8 flex items-center gap-2.5">
          <div className="grid size-8 place-items-center rounded-md bg-forest text-sm font-semibold text-white">
            B
          </div>
          <div className="leading-tight">
            <p className="text-sm font-semibold tracking-tight">Boom</p>
            <p className="text-xs text-ink-subtle">Administración</p>
          </div>
        </div>

        <form action={formAction} className="space-y-4">
          <label className="block">
            <span className="text-xs font-medium text-ink-muted">Email</span>
            <input
              name="email"
              type="email"
              required
              autoComplete="email"
              className={`${INPUT} mt-1.5 w-full`}
            />
          </label>
          <label className="block">
            <span className="text-xs font-medium text-ink-muted">Contraseña</span>
            <input
              name="password"
              type="password"
              required
              autoComplete="current-password"
              className={`${INPUT} mt-1.5 w-full`}
            />
          </label>

          {state?.error && <p className="text-sm text-negative">{state.error}</p>}

          <button type="submit" disabled={pending} className={`${BTN} w-full disabled:opacity-60`}>
            {pending ? "Ingresando…" : "Ingresar"}
          </button>
        </form>
      </div>
    </main>
  );
}
