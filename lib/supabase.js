// Minimal Supabase client using fetch only (no packages). Server-side use only: it holds the secret key.
function makeSupabase(env, fetchImpl) {
  const url = String(env.SUPABASE_URL || "").replace(/\/$/, "");
  const pub = env.SUPABASE_PUBLISHABLE_KEY || env.SUPABASE_ANON_KEY || "";
  const secret = env.SUPABASE_SECRET_KEY || env.SUPABASE_SERVICE_ROLE_KEY || "";
  // New-style keys (sb_...) go in the apikey header only. Older JWT-style keys are also sent as a Bearer token.
  const headers = (key, extra) => {
    const h = { apikey: key, "Content-Type": "application/json", ...extra };
    if (key.startsWith("eyJ") && !h.Authorization) h.Authorization = "Bearer " + key;
    return h;
  };
  async function call(path, key, { method = "GET", body, prefer, bearer } = {}) {
    const extra = {}; if (prefer) extra.Prefer = prefer; if (bearer) extra.Authorization = "Bearer " + bearer;
    const r = await fetchImpl(url + path, { method, headers: headers(key, extra), body: body === undefined ? undefined : JSON.stringify(body) });
    let data = null; try { data = await r.json(); } catch (e) {}
    return { ok: r.ok, status: r.status, data };
  }
  const q = encodeURIComponent;
  return {
    configured: () => !!(url && pub && secret),
    // Creates a login. confirmed = true skips the email check (no email is sent).
    createUser: (email, password, confirmed = true) => call("/auth/v1/admin/users", secret, { method: "POST", body: { email, password, email_confirm: confirmed } }),
    deleteUser: (id) => call("/auth/v1/admin/users/" + q(id), secret, { method: "DELETE" }),
    setPassword: (id, password) => call("/auth/v1/admin/users/" + q(id), secret, { method: "PUT", body: { password } }),
    passwordLogin: (email, password) => call("/auth/v1/token?grant_type=password", pub, { method: "POST", body: { email, password } }),
    // Emails sent by Supabase (needs an email service set up in the Supabase dashboard)
    resendConfirmation: (email, redirectTo) => call("/auth/v1/resend?redirect_to=" + q(redirectTo), pub, { method: "POST", body: { type: "signup", email } }),
    sendRecovery: (email, redirectTo) => call("/auth/v1/recover?redirect_to=" + q(redirectTo), pub, { method: "POST", body: { email } }),
    // Sets a new password using the one-time token from the reset email
    resetPassword: (accessToken, password) => call("/auth/v1/user", pub, { method: "PUT", body: { password }, bearer: accessToken }),
    rest: (method, pathAndQuery, body, prefer) => call("/rest/v1/" + pathAndQuery, secret, { method, body, prefer }),
  };
}
module.exports = { makeSupabase };
