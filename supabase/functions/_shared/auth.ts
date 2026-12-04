import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

export function isServiceRoleJwt(token: string): boolean {
  try {
    const part = token.split(".")[1];
    if (!part) return false;
    const normalized = part.replace(/-/g, "+").replace(/_/g, "/");
    const claims = JSON.parse(atob(normalized.padEnd(Math.ceil(normalized.length / 4) * 4, "=")));
    return claims.role === "service_role";
  } catch {
    return false;
  }
}

export function createAdminClient(url: string, serviceKey: string) {
  return createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

export async function validateCaller(token: string, url: string, publishableKey: string) {
  if (isServiceRoleJwt(token)) return { actorId: null as string | null, isServiceRole: true, error: null as string | null };
  if (!publishableKey) return { actorId: null, isServiceRole: false, error: "Supabase publishable key is not configured." };
  const userClient = createClient(url, publishableKey, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: "Bearer " + token } },
  });
  const { data, error } = await userClient.auth.getUser();
  if (error || !data.user) return { actorId: null, isServiceRole: false, error: "Invalid user session." };
  return { actorId: data.user.id, isServiceRole: false, error: null };
}
