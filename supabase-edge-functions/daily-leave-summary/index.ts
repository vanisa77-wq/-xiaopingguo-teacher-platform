// 每天固定時間（07:30、19:00）由 pg_cron 排程呼叫，
// 自動整理「今日／明日」老師請假（已核准）與幼兒請假看板內容，推播到「小蘋果smithapple」群組。
// 跟 notify-line 一樣走官方帳號主動推播（付費額度），所以只安排一天兩次，不會頻繁發送。
import { createClient } from "jsr:@supabase/supabase-js@2";

const LINE_CHANNEL_ACCESS_TOKEN = Deno.env.get("LINE_CHANNEL_ACCESS_TOKEN")!;
const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

const WEEKDAY = ["日", "一", "二", "三", "四", "五", "六"];

function taipeiDate(offsetDays: number) {
  const now = new Date();
  const shifted = new Date(now.getTime() + 8 * 60 * 60 * 1000 + offsetDays * 24 * 60 * 60 * 1000);
  const y = shifted.getUTCFullYear();
  const m = shifted.getUTCMonth() + 1;
  const d = shifted.getUTCDate();
  const dateKey = `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
  const rocLabel = `${y - 1911}/${String(m).padStart(2, "0")}/${String(d).padStart(2, "0")}(${WEEKDAY[shifted.getUTCDay()]})`;
  return { dateKey, rocLabel };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });

  try {
    const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);
    const today = taipeiDate(0);
    const tomorrow = taipeiDate(1);

    async function sectionFor(dateKey: string, label: string) {
      const [teacherLeaveResult, childLeaveResult] = await Promise.all([
        supabase
          .from("leave_requests")
          .select("leave_type, teachers!leave_requests_teacher_id_fkey(name)")
          .eq("status", "approved")
          .lte("start_date", dateKey)
          .gte("end_date", dateKey),
        supabase
          .from("child_leave_requests")
          .select("leave_type, reason, children(name)")
          .lte("start_date", dateKey)
          .gte("end_date", dateKey),
      ]);
      const teacherLines = (teacherLeaveResult.data || [])
        .map((r: any) => r.teachers ? `・${r.teachers.name}老師（${r.leave_type}）` : null)
        .filter(Boolean);
      const childLines = (childLeaveResult.data || [])
        .map((r: any) => r.children ? `・${r.children.name}（${r.leave_type}${r.reason ? "：" + r.reason : ""}）` : null)
        .filter(Boolean);
      return `${label}`
        + `\n老師請假：\n${teacherLines.length ? teacherLines.join("\n") : "無"}`
        + `\n幼兒請假：\n${childLines.length ? childLines.join("\n") : "無"}`;
    }

    const todaySection = await sectionFor(today.dateKey, `📅 今日 ${today.rocLabel}`);
    const tomorrowSection = await sectionFor(tomorrow.dateKey, `📅 明日 ${tomorrow.rocLabel}`);
    const text = `■ 請假看板提醒\n\n${todaySection}\n\n${tomorrowSection}`;

    const { data: settingsData, error: settingsError } = await supabase
      .from("app_settings")
      .select("value")
      .eq("key", "line_group_id")
      .maybeSingle();

    if (settingsError || !settingsData?.value) {
      return new Response(
        JSON.stringify({ error: "尚未取得群組 ID，請先在「小蘋果smithapple」群組裡發一則訊息觸發 webhook" }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    const lineRes = await fetch("https://api.line.me/v2/bot/message/push", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": `Bearer ${LINE_CHANNEL_ACCESS_TOKEN}`,
      },
      body: JSON.stringify({ to: settingsData.value, messages: [{ type: "text", text }] }),
    });

    if (!lineRes.ok) {
      const detail = await lineRes.text();
      console.error("LINE push failed:", detail);
      return new Response(JSON.stringify({ error: "LINE push failed", detail }), {
        status: 502,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    return new Response(JSON.stringify({ ok: true }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (err) {
    console.error("daily-leave-summary error:", err);
    return new Response(JSON.stringify({ error: String(err) }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
