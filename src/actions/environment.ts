"use server";

import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { requireViewer } from "@/lib/auth";
import {
  ENV_COOKIE,
  isAppEnvironment,
  type AppEnvironment,
} from "@/lib/environment";

export async function switchEnvironment(formData: FormData) {
  await requireViewer();
  const next = String(formData.get("environment") ?? "").trim();
  if (!isAppEnvironment(next)) {
    throw new Error("Invalid environment");
  }
  const jar = await cookies();
  jar.set(ENV_COOKIE, next as AppEnvironment, {
    path: "/",
    sameSite: "lax",
    httpOnly: true,
  });
  revalidatePath("/", "layout");
}
