// 老師個人範圍的資料存取（不需班級歸屬，只要是有效在職老師）：
// 取代前端直接用 anon key 讀寫 attendance_records、health_reports、leave_requests、daily_summary_sent 的舊做法。
// 所有動作都要先驗證 LINE ID Token，換成可信的老師身分，不能信任前端傳來的 teacherId。
import { createClient } from "jsr:@supabase/supabase-js@2";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const LIFF_CHANNEL_ID = "2010502859";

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
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.sub) throw new Error(`LINE 登入驗證失敗（${data.error || res.status}：${data.error_description || "請重新整理頁面"}）`);
  return data.sub as string;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });

  try {
    const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);
    const body = await req.json();
    const { action, idToken, date, clockType, reason, report } = body;
    if (!idToken) throw new Error("缺少登入驗證資訊");
    const lineUserId = await verifyLineIdToken(idToken);

    const { data: teacher } = await supabase.from("teachers")
      .select("id, name, is_active").eq("line_user_id", lineUserId).maybeSingle();
    if (!teacher || !teacher.is_active) throw new Error("老師身分無效，請重新整理頁面");
    const teacherId = teacher.id;

    if (action === "attendance_get_today") {
      const { data, error } = await supabase.from("attendance_records")
        .select("clock_type, clock_time").eq("teacher_id", teacherId).eq("work_date", date).order("clock_time");
      if (error) throw error;
      return json({ ok: true, records: data || [] });
    }

    if (action === "attendance_clock") {
      const { error } = await supabase.from("attendance_records").insert({ teacher_id: teacherId, work_date: date, clock_type: clockType });
      if (error) throw error;
      return json({ ok: true });
    }

    if (action === "attendance_reset") {
      const { data: existing } = await supabase.from("attendance_records")
        .select("clock_time").eq("teacher_id", teacherId).eq("work_date", date).eq("clock_type", clockType).maybeSingle();
      const { error: delError } = await supabase.from("attendance_records")
        .delete().eq("teacher_id", teacherId).eq("work_date", date).eq("clock_type", clockType);
      if (delError) throw delError;
      await supabase.from("attendance_corrections").insert({
        teacher_id: teacherId, work_date: date, clock_type: clockType,
        old_clock_time: existing?.clock_time || null, reason: reason || "（未填寫原因）",
      });
      return json({ ok: true });
    }

    if (action === "health_report_submit") {
      const { error } = await supabase.from("health_reports").insert({
        teacher_id: teacherId,
        report_date: date,
        temperature: Number(report.temperature),
        condition: report.status === "正常" ? "normal" : "symptomatic",
        symptoms: report.symptoms || [],
        medical_status: report.treatment === "已就診服藥中" ? "treated" : (report.treatment === "尚未就診" ? "not_seen" : null),
        note: report.note || "",
      });
      if (error) throw error;
      return json({ ok: true });
    }

    return json({ error: "unknown action" }, 400);
  } catch (err) {
    console.error("teacher-self-api error:", err);
    const message = err instanceof Error ? err.message : (err as any)?.message || JSON.stringify(err);
    return json({ error: message }, 500);
  }
});
