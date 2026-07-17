// 老師身分驗證與綁定：取代前端直接信任 liff.getProfile() 的 userId、直接改資料庫的舊做法。
// 所有動作都要先驗證 LINE 核發的 ID Token（liff.getIDToken()），驗證通過拿到的 sub（LINE userId）
// 才是可信的身分，不能信任前端傳來的任何 teacherId／userId。
import { createClient } from "jsr:@supabase/supabase-js@2";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const LIFF_CHANNEL_ID = "2010502859"; // LINE Login 頻道 ID，是 LIFF_ID（2010502859-Lw8Btj2R）「-」前面那段數字，驗證 id_token 的 aud 要用純頻道 ID，不能用完整 LIFF_ID

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });
}

async function verifyLineIdToken(idToken: string): Promise<string> {
  const res = await fetch("https://api.line.me/oauth2/v2.1/verify", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ id_token: idToken, client_id: LIFF_CHANNEL_ID }),
  });
  const data = await res.json().catch(()=>({}));
  if (!res.ok || !data.sub) throw new Error(`LINE 登入驗證失敗（${data.error || res.status}：${data.error_description || "請重新整理頁面"}）`);
  return data.sub as string;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });

  try {
    const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);
    const { action, idToken, teacherId, bindingCode } = await req.json();
    if (!idToken) throw new Error("缺少登入驗證資訊");
    const lineUserId = await verifyLineIdToken(idToken);

    if (action === "whoami") {
      const { data: teacher } = await supabase.from("teachers")
        .select("id, teacher_code, name, is_director, hire_date, is_active")
        .eq("line_user_id", lineUserId).maybeSingle();
      if (!teacher || !teacher.is_active) return json({ ok: true, bound: false });
      return json({ ok: true, bound: true, teacher: { id: teacher.id, teacher_code: teacher.teacher_code, name: teacher.name, is_director: teacher.is_director, hire_date: teacher.hire_date } });
    }

    if (action === "list_for_binding") {
      const { data, error } = await supabase.from("teachers").select("id, name, teacher_code").eq("is_active", true).order("name");
      if (error) throw error;
      return json({ ok: true, teachers: data || [] });
    }

    if (action === "bind") {
      if (!teacherId || !bindingCode) throw new Error("請選擇姓名並輸入綁定碼");
      const { data: teacher } = await supabase.from("teachers")
        .select("id, is_active, line_user_id, binding_code").eq("id", teacherId).maybeSingle();
      if (!teacher || !teacher.is_active) throw new Error("找不到這位老師，請聯繫主任確認");
      if (teacher.line_user_id) throw new Error("這個帳號已經完成綁定，如需重新綁定請聯繫主任協助");
      if (String(teacher.binding_code || "") !== String(bindingCode).trim()) throw new Error("綁定碼不正確，請向主任確認");
      const { error } = await supabase.from("teachers").update({ line_user_id: lineUserId }).eq("id", teacherId);
      if (error) throw error;
      return json({ ok: true });
    }

    return json({ error: "unknown action" }, 400);
  } catch (err) {
    console.error("teacher-auth error:", err);
    const message = err instanceof Error ? err.message : (err as any)?.message || JSON.stringify(err);
    return json({ error: message }, 500);
  }
});
