// LINE Messaging API webhook
// 用途 1：當「小蘋果smithapple」群組裡有任何事件（例如有人傳訊息、機器人被加入群組）發生時，
//        LINE 會呼叫這個網址，我們從事件裡讀出 groupId 存起來，之後 notify-line 才知道要推播到哪個群組。
// 用途 2：主任在官方帳號（一對一或群組）傳「出勤」，用 reply 回覆今日全校出缺勤統計。
//        reply（回覆）不扣 LINE 訊息額度；只有 push（主動推播）才會扣。
//        每次都即時計算，老師事後把「未到」改成「全到」，再傳一次「出勤」就是最新數字。
import { createClient } from "jsr:@supabase/supabase-js@2";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const LINE_CHANNEL_ACCESS_TOKEN = Deno.env.get("LINE_CHANNEL_ACCESS_TOKEN")!;

const ATTENDANCE_KEYWORDS = ["出勤", "出缺勤", "全校出勤", "全校出缺勤"];
const WEEKDAYS = ["日", "一", "二", "三", "四", "五", "六"];

// 台灣時間的今天（YYYY-MM-DD）
function taipeiToday(): string {
  return new Date(Date.now() + 8 * 60 * 60 * 1000).toISOString().slice(0, 10);
}
function toROCWithWeekday(dateKey: string): string {
  const [y, m, d] = dateKey.split("-").map(Number);
  const dow = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return `${y - 1911}/${String(m).padStart(2, "0")}/${String(d).padStart(2, "0")}（${WEEKDAYS[dow]}）`;
}
function taipeiTimeText(): string {
  return new Date(Date.now() + 8 * 60 * 60 * 1000).toISOString().slice(11, 16);
}

function buildAttendanceText(summary: any): string {
  const classes = summary?.classes || [];
  const sum = (k: string) => classes.reduce((s: number, c: any) => s + (c[k] || 0), 0);
  const total = sum("total"), present = sum("present"), absent = sum("absent");
  const personal = sum("personal_leave"), sick = sum("sick_leave"), unmarked = sum("unmarked");
  const late = sum("late"), early = sum("early_pickup");

  const lines: string[] = [];
  lines.push(`■ 全校出缺勤 ${toROCWithWeekday(summary.date)}`);
  lines.push(`（${taipeiTimeText()} 即時統計）`);
  lines.push("");
  lines.push(`應到 ${total}｜已到 ${present}｜未到 ${absent}｜事假 ${personal}｜病假 ${sick}${unmarked ? `｜未點名 ${unmarked}` : ""}`);
  if (late || early) lines.push(`（已到含：晚到 ${late}、提早接回 ${early}）`);

  for (const c of classes) {
    lines.push("");
    const done = c.unmarked === 0 ? "✅" : "⏳";
    lines.push(`${done} ${c.class_name}　應到 ${c.total}／已到 ${c.present}`);
    if (c.absent_names?.length) lines.push(`　未到：${c.absent_names.join("、")}`);
    if (c.leave_names?.length) lines.push(`　請假：${c.leave_names.join("、")}`);
    if (c.unmarked_names?.length) lines.push(`　未點名：${c.unmarked_names.join("、")}`);
  }

  const pending = classes.filter((c: any) => c.unmarked > 0).map((c: any) => c.class_name);
  lines.push("");
  lines.push(pending.length ? `⏳ 尚未點完名：${pending.join("、")}` : "✅ 各班皆已完成點名");
  lines.push("老師之後若更改點名，再傳「出勤」即可看最新統計。");
  return lines.join("\n");
}

async function reply(replyToken: string, text: string) {
  const res = await fetch("https://api.line.me/v2/bot/message/reply", {
    method: "POST",
    headers: { "Content-Type": "application/json", "Authorization": `Bearer ${LINE_CHANNEL_ACCESS_TOKEN}` },
    body: JSON.stringify({ replyToken, messages: [{ type: "text", text }] }),
  });
  if (!res.ok) console.error("LINE reply failed:", await res.text());
}

Deno.serve(async (req) => {
  try {
    const body = await req.json();
    const events = body.events || [];
    const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);
    for (const event of events) {
      const groupId = event.source?.groupId;
      if (groupId) {
        await supabase
          .from("app_settings")
          .upsert({ key: "line_group_id", value: groupId, updated_at: new Date().toISOString() });
      }

      // 「出勤」關鍵字：只回覆給主任（依 teachers.line_user_id + is_director 判斷），其他人傳不會有反應
      const text = event.type === "message" && event.message?.type === "text" ? String(event.message.text || "").trim() : "";
      if (text && ATTENDANCE_KEYWORDS.includes(text) && event.replyToken && event.source?.userId) {
        const { data: teacher } = await supabase.from("teachers")
          .select("is_director, is_active").eq("line_user_id", event.source.userId).maybeSingle();
        if (!teacher?.is_director || !teacher.is_active) continue;
        const { data: summary, error } = await supabase.rpc("school_attendance_summary", { p_date: taipeiToday() });
        if (error) {
          console.error("school_attendance_summary error:", error);
          await reply(event.replyToken, "目前無法讀取出缺勤資料，請稍後再試。");
          continue;
        }
        await reply(event.replyToken, buildAttendanceText(summary));
      }
    }
    return new Response("OK", { status: 200 });
  } catch (err) {
    console.error("line-webhook error:", err);
    // 一律回 200，避免 LINE 因為我們這邊出錯而一直重送
    return new Response("OK", { status: 200 });
  }
});
