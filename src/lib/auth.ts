import { headers } from "next/headers";
import { getIdentity } from "../../cursor/identity";

export type Viewer = {
  sub: string;
  name: string;
  email: string;
  simulated: boolean;
};

export async function getViewer(): Promise<Viewer | null> {
  const identity = await getIdentity(await headers());
  if (!identity.verified) return null;
  return {
    sub: identity.sub,
    name: identity.name || identity.email || "Admin",
    email: identity.email,
    simulated: identity.simulated === true,
  };
}

export async function requireViewer(): Promise<Viewer> {
  const viewer = await getViewer();
  if (!viewer) {
    throw new Error("Sign-in required");
  }
  return viewer;
}
