"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import {
  authenticateUser,
  clearSession,
  createSession,
  environmentForRole,
} from "@/lib/auth";
import { ENV_COOKIE } from "@/lib/environment";

export type LoginState = {
  error?: string;
};

export async function loginAction(
  _prev: LoginState,
  formData: FormData,
): Promise<LoginState> {
  const username = String(formData.get("username") ?? "").trim();
  const password = String(formData.get("password") ?? "");
  if (!username || !password) {
    return { error: "Enter a username and password." };
  }

  const viewer = await authenticateUser(username, password);
  if (!viewer) {
    return { error: "Invalid username or password." };
  }

  await createSession(viewer);
  const jar = await cookies();
  jar.set(ENV_COOKIE, environmentForRole(viewer.role), {
    path: "/",
    sameSite: "lax",
    httpOnly: true,
  });
  redirect("/");
}

export async function logoutAction() {
  await clearSession();
  const jar = await cookies();
  jar.delete(ENV_COOKIE);
  redirect("/login");
}
