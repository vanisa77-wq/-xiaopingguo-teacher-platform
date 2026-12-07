// 班級／幼兒範圍的資料存取：取代前端直接用 anon key 讀寫 classes、children、
// roll_call_records、child_leave_requests、incident_reports 的舊做法。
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

// 全校出缺勤文字（與 line-webhook「出勤」回覆格式相同）
const WEEKDAYS = ["日", "一", "二", "三", "四", "五", "六"];
function toROCWithWeekday(dateKey: string): string {
  const [y, m, d] = dateKey.split("-").map(Number);
  const dow = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return `${y - 1911}/${String(m).padStart(2, "0")}/${String(d).padStart(2, "0")}（${WEEKDAYS[dow]}）`;
}
function buildAttendanceText(summary: any, note: string): string {
  const classes = summary?.classes || [];
  const sum = (k: string) => classes.reduce((s: number, c: any) => s + (c[k] || 0), 0);
  const unmarked = sum("unmarked"), late = sum("late"), early = sum("early_pickup");
  const time = new Date(Date.now() + 8 * 60 * 60 * 1000).toISOString().slice(11, 16);
  const lines: string[] = [];
  lines.push(`■ 全校出缺勤 ${toROCWithWeekday(summary.date)}`);
  lines.push(`（${time} ${note}）`);
  lines.push("");
  lines.push(`應到 ${sum("total")}｜已到 ${sum("present")}｜未到 ${sum("absent")}｜事假 ${sum("personal_leave")}｜病假 ${sum("sick_leave")}${unmarked ? `｜未點名 ${unmarked}` : ""}`);
  if (late || early) lines.push(`（已到含：晚到 ${late}、提早接回 ${early}）`);
  for (const c of classes) {
    lines.push("");
    lines.push(`${c.unmarked === 0 ? "✅" : "⏳"} ${c.class_name}　應到 ${c.total}／已到 ${c.present}`);
    if (c.absent_names?.length) lines.push(`　未到：${c.absent_names.join("、")}`);
    if (c.leave_names?.length) lines.push(`　請假：${c.leave_names.join("、")}`);
    if (c.unmarked_names?.length) lines.push(`　未點名：${c.unmarked_names.join("、")}`);
  }
  const pending = classes.filter((c: any) => c.unmarked > 0).map((c: any) => c.class_name);
  lines.push("");
  lines.push(pending.length ? `⏳ 尚未點完名：${pending.join("、")}` : "✅ 各班皆已完成點名");
  lines.push("之後若更改點名，主任可傳「出勤」看最新統計。");
  return lines.join("\n");
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });

  try {
    const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);
    const body = await req.json();
    const { action, idToken, classId, childId, status, note, leaveType, reason, startDate, endDate, incident } = body;
    if (!idToken) throw new Error("缺少登入驗證資訊");
    const lineUserId = await verifyLineIdToken(idToken);

    const { data: teacher } = await supabase.from("teachers")
      .select("id, name, is_active, is_director").eq("line_user_id", lineUserId).maybeSingle();
    if (!teacher || !teacher.is_active) throw new Error("老師身分無效，請重新整理頁面");
    const teacherId = teacher.id;

    async function assertOwnsClass(classIdToCheck: string) {
      if (teacher!.is_director) return;
      const { data: cls } = await supabase.from("classes").select("teacher_ids").eq("id", classIdToCheck).maybeSingle();
      if (!cls || !(cls.teacher_ids || []).includes(teacherId)) throw new Error("這個老師沒有這個班級的權限");
    }

    if (action === "get_classes_and_children") {
      const [classesResult, childrenResult] = await Promise.all([
        supabase.from("classes").select("id, name, teacher_ids, is_active").eq("is_active", true).order("name"),
        supabase.from("children").select("id, class_id, seq_no, name, birth_date, gender, is_active").eq("is_active", true).order("seq_no"),
      ]);
      if (classesResult.error) throw classesResult.error;
      if (childrenResult.error) throw childrenResult.error;
      return json({ ok: true, classes: classesResult.data || [], children: childrenResult.data || [], me: { id: teacherId, name: teacher!.name, is_director: teacher!.is_director } });
    }

    if (action === "roll_call_get") {
      await assertOwnsClass(classId);
      const { data: kids } = await supabase.from("children").select("id").eq("class_id", classId);
      const childIds = (kids || []).map((k: any) => k.id);
      if (!childIds.length) return json({ ok: true, rollCall: [], childLeave: [] });
      const [rollCallResult, leaveResult] = await Promise.all([
        supabase.from("roll_call_records").select("child_id, status, note, teacher_id, teachers(name)").eq("roll_date", body.date).in("child_id", childIds),
        supabase.from("child_leave_requests").select("id, child_id, leave_type, reason").lte("start_date", body.date).gte("end_date", body.date).in("child_id", childIds),
      ]);
      if (rollCallResult.error) throw rollCallResult.error;
      if (leaveResult.error) throw leaveResult.error;
      return json({ ok: true, rollCall: rollCallResult.data || [], childLeave: leaveResult.data || [] });
    }

    if (action === "roll_call_save") {
      await assertOwnsClass(classId);
      const { error } = await supabase.from("roll_call_records").upsert(
        { child_id: childId, roll_date: body.date, status, note: note || null, teacher_id: teacherId },
        { onConflict: "child_id,roll_date" }
      );
      if (error) throw error;
      return json({ ok: true });
    }

    if (action === "roll_call_set_all_present") {
      await assertOwnsClass(classId);
      const { data: kids, error: kidsError } = await supabase.from("children").select("id").eq("class_id", classId);
      if (kidsError) throw kidsError;
      const rows = (kids || []).map((k: any) => ({ child_id: k.id, roll_date: body.date, status: "全到", teacher_id: teacherId }));
      if (rows.length) {
        const { error } = await supabase.from("roll_call_records").upsert(rows, { onConflict: "child_id,roll_date" });
        if (error) throw error;
      }
      return json({ ok: true });
    }

    if (action === "roll_call_sync_leave") {
      await assertOwnsClass(classId);
      const { data: existing } = await supabase.from("child_leave_requests")
        .select("id, reason").eq("child_id", childId).lte("start_date", body.date).gte("end_date", body.date).maybeSingle();
      if (existing) {
        const { error } = await supabase.from("child_leave_requests")
          .update({ leave_type: leaveType, reason: reason || existing.reason || null }).eq("id", existing.id);
        if (error) throw error;
        return json({ ok: true, id: existing.id });
      }
      const { data, error } = await supabase.from("child_leave_requests").insert({
        child_id: childId, teacher_id: teacherId, leave_type: leaveType, start_date: body.date, end_date: body.date, reason: reason || null,
      }).select("id").single();
      if (error) throw error;
      return json({ ok: true, id: data.id });
    }

    if (action === "child_leave_check_overlap") {
      const { data, error } = await supabase.from("child_leave_requests")
        .select("leave_type, start_date, end_date").eq("child_id", childId).lte("start_date", endDate).gte("end_date", startDate);
      if (error) throw error;
      return json({ ok: true, overlapping: data || [] });
    }

    if (action === "child_leave_create") {
      const { error } = await supabase.from("child_leave_requests").insert({
        child_id: childId, teacher_id: teacherId, leave_type: leaveType, start_date: startDate, end_date: endDate, reason: reason || null,
      });
      if (error) throw error;
      return json({ ok: true });
    }

    if (action === "child_leave_list_month") {
      const { data, error } = await supabase.from("child_leave_requests")
        .select("id, child_id, leave_type, start_date, end_date, reason, children(name, class_id)")
        .lte("start_date", body.monthEnd).gte("end_date", body.monthStart).order("start_date");
      if (error) throw error;
      return json({ ok: true, records: data || [] });
    }

    if (action === "child_leave_update") {
      const { error } = await supabase.from("child_leave_requests").update({
        leave_type: leaveType, start_date: startDate, end_date: endDate, reason: reason || null,
      }).eq("id", body.id);
      if (error) throw error;
      return json({ ok: true });
    }

    if (action === "child_leave_delete") {
      const { error } = await supabase.from("child_leave_requests").delete().eq("id", body.id);
      if (error) throw error;
      return json({ ok: true });
    }

    // 全校出缺勤統計（只限主任）：與 LINE「出勤」關鍵字回覆共用同一個資料庫函式，數字一致
    if (action === "school_attendance_summary") {
      if (!teacher!.is_director) throw new Error("只有主任可以查看全校出缺勤");
      const { data, error } = await supabase.rpc("school_attendance_summary", { p_date: body.date });
      if (error) throw error;
      return json({ ok: true, summary: data });
    }

    // 全校出缺勤「代發到群組」：老師在群組打開平台時呼叫，符合條件就搶下今天的發送權並回傳訊息文字，
    // 由前端用 liff.sendMessages() 以老師本人身分發到群組（不扣官方帳號訊息額度）。
    // 條件：今天還沒發過，且（各班都點完名，或台灣時間 11:00 後且今天已有點名紀錄）。
    if (action === "attendance_group_claim") {
      const date = body.date;
      const { data: summary, error } = await supabase.rpc("school_attendance_summary", { p_date: date });
      if (error) throw error;
      const classes = summary?.classes || [];
      const allDone = classes.length > 0 && classes.every((c: any) => c.unmarked === 0);
      const taipeiHour = new Date(Date.now() + 8 * 60 * 60 * 1000).getUTCHours();
      let fallback = false;
      if (!allDone) {
        if (taipeiHour < 11) return json({ ok: true, send: false });
        const { count } = await supabase.from("roll_call_records").select("id", { count: "exact", head: true }).eq("roll_date", date);
        if (!count) return json({ ok: true, send: false });
        fallback = true;
      }
      const { data: claimed, error: claimError } = await supabase.rpc("claim_daily_summary_slot", { p_slot: "attendance_group", p_date: date });
      if (claimError) throw claimError;
      if (!claimed) return json({ ok: true, send: false });
      return json({ ok: true, send: true, text: buildAttendanceText(summary, fallback ? "11:00 後尚有班級未點完名" : "各班已點完名") });
    }

    // 前端發送失敗時把今天的發送權還回去，下一位老師可以再發
    if (action === "attendance_group_release") {
      await supabase.from("daily_summary_sent").update({ sent_date: "2000-01-01" })
        .eq("slot", "attendance_group").eq("sent_date", body.date);
      return json({ ok: true });
    }

    if (action === "incident_create") {
      const { error } = await supabase.from("incident_reports").insert({
        child_id: childId,
        teacher_id: teacherId,
        incident_type: incident.incident_type,
        occurred_at: incident.occurred_at,
        description: incident.description || null,
        handling: incident.handling || null,
        parent_notified: !!incident.parent_notified,
      });
      if (error) throw error;
      return json({ ok: true });
    }

    return json({ error: "unknown action" }, 400);
  } catch (err) {
    console.error("class-api error:", err);
    const message = err instanceof Error ? err.message : (err as any)?.message || JSON.stringify(err);
    return json({ error: message }, 500);
  }
});
