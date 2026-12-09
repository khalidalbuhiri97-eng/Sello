import { createClient } from "https://esm.sh/@supabase/supabase-js@2.57.0";
const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info, x-application-name, x-supabase-api-version, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version", "Access-Control-Allow-Methods": "POST, OPTIONS", "Access-Control-Max-Age": "86400" };
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });
Deno.serve(async (req: Request) => {
 if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
 if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);
 const url = Deno.env.get("SUPABASE_URL")!;
 const anon = Deno.env.get("SUPABASE_ANON_KEY")!;
 const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
 const authHeader = req.headers.get("Authorization") || "";
 if (!authHeader.startsWith("Bearer ")) return json({ error: "unauthorized" }, 401);
 const userClient = createClient(url, anon, { global: { headers: { Authorization: authHeader } }, auth: { persistSession: false, autoRefreshToken: false } });
 const { data: { user }, error: userError } = await userClient.auth.getUser();
 if (userError || !user) return json({ error: "unauthorized" }, 401);
 const admin = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
 try {
  const body = await req.json();
  if (body.action === "developer_me") {
   if (user.app_metadata?.sello_role !== "integration_developer" || !user.email_confirmed_at) return json({ error: "developer_identity_not_verified" }, 403);
   const { data: account, error } = await admin.from("integration_developer_accounts").select("id,partner_id,provider_system_id,full_name,email,job_title,status,permissions,email_verified_at,last_login_at").eq("auth_user_id", user.id).maybeSingle();
   if (error) throw error;
   if (!account || ["revoked","suspended"].includes(account.status)) return json({ error: "developer_account_unavailable" }, 403);
   if (account.status !== "active") return json({ pending_activation: true, account });
   const { data: partner, error: pe } = await admin.from("integration_partners").select("brand_name,legal_name,website_url,contact_email").eq("id", account.partner_id).maybeSingle(); if (pe) throw pe;
   let systems:any[]=[];
   let query=admin.from("integration_provider_systems").select("id,system_name,category,api_base_url,api_version,documentation_url,auth_type,capabilities,sandbox_available,webhook_supported,integration_status").eq("partner_id",account.partner_id);
   if(account.provider_system_id) query=query.eq("id",account.provider_system_id);
   const {data:systemRows,error:se}=await query; if(se) throw se; systems=systemRows||[];
   await admin.from("integration_developer_accounts").update({last_login_at:new Date().toISOString()}).eq("id",account.id);
   return json({pending_activation:false,account,partner,systems});
  }
  const { data: isAdmin, error: adminError } = await userClient.rpc("current_user_is_platform_admin");
  if (adminError || isAdmin !== true) return json({ error: "not_authorized" }, 403);
  if (body.action === "list") {
   const { data, error } = await admin.from("integration_developer_accounts").select("id,partner_id,provider_system_id,full_name,email,job_title,status,permissions,invited_at,email_verified_at,last_login_at").order("created_at", { ascending: false });
   if (error) throw error;
   const developers = (data || []).map((row: any) => ({ ...row, developer_id: row.id }));
   for (const developer of developers) {
    if (developer.status === "invited" && !developer.email_verified_at) {
     const { data: account } = await admin.from("integration_developer_accounts").select("auth_user_id").eq("id", developer.developer_id).maybeSingle();
     if (account?.auth_user_id) {
      const { data: authData } = await admin.auth.admin.getUserById(account.auth_user_id);
      const confirmedAt = authData.user?.email_confirmed_at;
      if (confirmedAt) {
       await admin.from("integration_developer_accounts").update({ email_verified_at: confirmedAt, updated_at: new Date().toISOString() }).eq("id", developer.developer_id);
       developer.email_verified_at = confirmedAt;
      }
     }
    }
   }
   return json({ developers });
  }
  if (body.action === "invite") {
   const fullName = String(body.full_name || "").trim();
   const email = String(body.email || "").trim().toLowerCase();
   const partnerId = String(body.partner_id || "");
   const systemId = body.provider_system_id ? String(body.provider_system_id) : null;
   const jobTitle = String(body.job_title || "").trim() || null;
   const allowedPermissions = ["read_docs", "read_api_contracts", "run_sandbox_tests", "submit_test_results"];
   const permissions = Array.isArray(body.permissions) ? [...new Set(body.permissions.filter((p: unknown) => allowedPermissions.includes(String(p))))] : ["read_docs", "read_api_contracts", "run_sandbox_tests"];
   if (fullName.length < 2 || !email.includes("@") || !email.split("@")[1]?.includes(".") || email.includes(" ") || !partnerId || !permissions.length) return json({ error: "invalid_invitation_data" }, 400);
   const { data: partner, error: partnerError } = await admin.from("integration_partners").select("id").eq("id", partnerId).maybeSingle();
   if (partnerError || !partner) return json({ error: "partner_not_found" }, 404);
   if (systemId) {
    const { data: system, error: systemError } = await admin.from("integration_provider_systems").select("id").eq("id", systemId).eq("partner_id", partnerId).maybeSingle();
    if (systemError || !system) return json({ error: "system_not_found_for_partner" }, 400);
   }
   const { data: existing, error: existingError } = await admin.from("integration_developer_accounts").select("id").ilike("email", email).maybeSingle();
   if (existingError) throw existingError;
   if (existing) return json({ error: "developer_email_already_registered" }, 409);
   const requestOrigin = req.headers.get("origin");
   const redirectTo = Deno.env.get("DEVELOPER_INVITE_REDIRECT_URL") || (requestOrigin ? new URL("/developer-portal", requestOrigin).toString() : Deno.env.get("SITE_URL")) || undefined;
   const { data: invited, error: inviteError } = await admin.auth.admin.inviteUserByEmail(email, {
    redirectTo,
    data: { full_name: fullName, account_kind: "integration_developer" }
   });
   if (inviteError || !invited.user) throw inviteError || new Error("invite_user_failed");
   const { error: metadataError } = await admin.auth.admin.updateUserById(invited.user.id, {
    app_metadata: { ...(invited.user.app_metadata || {}), sello_role: "integration_developer" }
   });
   if (metadataError) {
    await admin.auth.admin.deleteUser(invited.user.id);
    throw metadataError;
   }
   const { error: insertError } = await admin.from("integration_developer_accounts").insert({
    partner_id: partnerId, provider_system_id: systemId, auth_user_id: invited.user.id,
    full_name: fullName, email, job_title: jobTitle, permissions, invited_by: user.id
   });
   if (insertError) {
    await admin.auth.admin.deleteUser(invited.user.id);
    throw insertError;
   }
   return json({ success: true, message: "تم إرسال دعوة تفعيل البريد الإلكتروني للمطور.", developer_id: invited.user.id });
  }
  if (body.action === "set_status") {
   const id = String(body.developer_id || "");
   const status = String(body.status || "");
   if (!id || !["active", "suspended", "revoked"].includes(status)) return json({ error: "invalid_status" }, 400);
   let verifiedAt: string | null = null;
   if (status === "active") { const {data: a,error: ae}=await admin.from("integration_developer_accounts").select("auth_user_id").eq("id",id).maybeSingle(); if(ae||!a?.auth_user_id)return json({error:"developer_not_found"},404); const {data:u,error:ue}=await admin.auth.admin.getUserById(a.auth_user_id); if(ue||!u.user?.email_confirmed_at)return json({error:"developer_email_not_verified"},409); verifiedAt=u.user.email_confirmed_at; }
   const { error } = await admin.from("integration_developer_accounts").update({ status, ...(verifiedAt ? {email_verified_at:verifiedAt} : {}), updated_at: new Date().toISOString() }).eq("id", id);
   if (error) throw error;
   return json({ success: true });
  }
  if (body.action === "activate") {
   const id = String(body.developer_id || "");
   if (!id) return json({ error: "developer_id_required" }, 400);
   const { data: account, error: accountError } = await admin.from("integration_developer_accounts").select("auth_user_id").eq("id", id).maybeSingle();
   if (accountError || !account?.auth_user_id) return json({ error: "developer_not_found" }, 404);
   const { data: authResult, error: authError } = await admin.auth.admin.getUserById(account.auth_user_id);
   if (authError || !authResult.user?.email_confirmed_at) return json({ error: "developer_email_not_verified" }, 409);
   const { error: updateError } = await admin.from("integration_developer_accounts").update({
    status: "active", email_verified_at: authResult.user.email_confirmed_at, updated_at: new Date().toISOString()
   }).eq("id", id);
   if (updateError) throw updateError;
   return json({ success: true, message: "تم تفعيل حساب المطور بعد التحقق من البريد." });
  }
  return json({ error: "unsupported_action" }, 400);
 } catch (error) {
  console.error("developer-portal-admin", error);
  return json({ error: error instanceof Error ? error.message : "internal_error" }, 500);
 }
});