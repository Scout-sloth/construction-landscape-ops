"use client";

import { useActionState } from "react";
import { loginAction, type LoginState } from "@/actions/auth";

const initial: LoginState = {};

export function LoginForm() {
  const [state, action, pending] = useActionState(loginAction, initial);

  return (
    <form action={action} className="stack" style={{ gap: "0.85rem" }} autoComplete="off">
      <label className="stack" style={{ gap: "0.35rem" }}>
        <span className="eyebrow">Username</span>
        <input
          name="username"
          autoComplete="off"
          required
          defaultValue="sandboxuser"
          placeholder="sandboxuser"
        />
      </label>
      <label className="stack" style={{ gap: "0.35rem" }}>
        <span className="eyebrow">Password</span>
        <input
          name="password"
          type="password"
          autoComplete="new-password"
          required
          defaultValue="sandbox123"
          placeholder="sandbox123"
        />
      </label>
      {state.error ? (
        <p style={{ margin: 0, color: "#8a2f1f", fontSize: "0.92rem" }}>
          {state.error}
        </p>
      ) : null}
      <button type="submit" className="btn" disabled={pending}>
        {pending ? "Signing in…" : "Sign in"}
      </button>
    </form>
  );
}
