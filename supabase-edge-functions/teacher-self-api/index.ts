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
    const { action, idToken, date, clockType, reason, report, id, slot, monthStart, monthEnd, leave } = body;
    if (!idToken) throw new Error("缺少登入驗證資訊");
    const lineUserId = await verifyLineIdToken(idToken);

    const { data: teacher } = await supabase.from("teachers")
      .select("id, name, is_active, is_director").eq("line_user_id", lineUserId).maybeSingle();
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

    if (action === "leave_board_month") {
      const { data, error } = await supabase.from("leave_requests")
        .select("leave_type, start_date, end_date, teachers!leave_requests_teacher_id_fkey(name)")
        .eq("status", "approved").lte("start_date", monthEnd).gte("end_date", monthStart);
      if (error) throw error;
      const { data: reminders, error: reminderError } = await supabase.from("calendar_reminders")
        .select("id, reminder_date, content")
        .lte("reminder_date", monthEnd).gte("reminder_date", monthStart)
        .order("reminder_date");
      if (reminderError) throw reminderError;
      return json({ ok: true, records: data || [], reminders: reminders || [] });
    }

    if (action === "reminder_add") {
      if (!teacher.is_director) throw new Error("只有主任可以新增提醒事項");
      const { error } = await supabase.from("calendar_reminders").insert({
        reminder_date: date,
        content: body.content,
        created_by_teacher_id: teacherId,
      });
      if (error) throw error;
      return json({ ok: true });
    }

    if (action === "reminder_delete") {
      if (!teacher.is_director) throw new Error("只有主任可以刪除提醒事項");
      const { error } = await supabase.from("calendar_reminders").delete().eq("id", id);
      if (error) throw error;
      return json({ ok: true });
    }

    if (action === "leave_approved_for_date") {
      const { data, error } = await supabase.from("leave_requests")
        .select("leave_type, early_leave_minutes, leave_start_time, leave_end_time, teachers!leave_requests_teacher_id_fkey(name, is_director)")
        .eq("status", "approved").lte("start_date", date).gte("end_date", date);
      if (error) throw error;
      return json({ ok: true, records: data || [] });
    }

    if (action === "handover_reminder_for_date") {
      const { data, error } = await supabase.from("leave_requests")
        .select("leave_type, early_leave_minutes, leave_start_time, leave_end_time, teachers!leave_requests_teacher_id_fkey(name), handover_teacher:teachers!leave_requests_handover_teacher_id_fkey(name)")
        .eq("status", "approved").not("handover_teacher_id", "is", null).eq("start_date", date);
      if (error) throw error;
      return json({ ok: true, records: data || [] });
    }

    if (action === "leave_my_unshared") {
      const { data, error } = await supabase.from("leave_requests")
        .select("id, leave_type, start_date, end_date, days, early_leave_minutes, early_leave_deduct_note, leave_start_time, leave_end_time")
        .eq("teacher_id", teacherId).eq("status", "approved").is("shared_to_group_at", null)
        .order("decided_at", { ascending: false });
      if (error) throw error;
      return json({ ok: true, records: data || [] });
    }

    if (action === "leave_mark_shared") {
      const { error } = await supabase.from("leave_requests")
        .update({ shared_to_group_at: new Date().toISOString() }).eq("id", id).eq("teacher_id", teacherId);
      if (error) throw error;
      return json({ ok: true });
    }

    if (action === "leave_check_overlap") {
      // 申請更改時要排除原假單本身（改分鐘數或時段、日期不變時，不能被原假單擋住）
      let query = supabase.from("leave_requests")
        .select("leave_type, start_date, end_date, status")
        .eq("teacher_id", teacherId).in("status", ["pending", "approved"])
        .lte("start_date", body.endDate).gte("end_date", body.startDate);
      if (body.excludeId) query = query.neq("id", body.excludeId);
      const { data, error } = await query;
      if (error) throw error;
      return json({ ok: true, overlapping: data || [] });
    }

    // 已核准的假單（近 30 天內與之後的）：已過的日期也要能申請更改，例如當天遇到颱風假沒用到
    if (action === "leave_my_approved_recent") {
      const cutoff = new Date(Date.now() - 30 * 86400000).toLocaleDateString("sv-SE", { timeZone: "Asia/Taipei" });
      const { data, error } = await supabase.from("leave_requests")
        .select("id, leave_type, start_date, end_date, days, reason, early_leave_minutes, early_leave_deduct_note, leave_start_time, leave_end_time")
        .eq("teacher_id", teacherId).eq("status", "approved").gte("end_date", cutoff)
        .order("start_date");
      if (error) throw error;
      const { data: pendingChanges, error: pendingError } = await supabase.from("leave_requests")
        .select("replaces_leave_id").eq("teacher_id", teacherId).eq("status", "pending").not("replaces_leave_id", "is", null);
      if (pendingError) throw pendingError;
      const changing = new Set((pendingChanges || []).map((r) => r.replaces_leave_id));
      return json({ ok: true, records: (data || []).map((r) => ({ ...r, change_pending: changing.has(r.id) })) });
    }

    // 近 14 天被主任退回的假單，讓老師看得到退回原因
    if (action === "leave_my_rejected_recent") {
      const cutoff = new Date(Date.now() - 14 * 86400000).toISOString();
      const { data, error } = await supabase.from("leave_requests")
        .select("id, leave_type, start_date, end_date, days, early_leave_minutes, leave_start_time, leave_end_time, director_note, decided_at, replaces_leave_id")
        .eq("teacher_id", teacherId).eq("status", "rejected").gte("decided_at", cutoff)
        .order("decided_at", { ascending: false });
      if (error) throw error;
      return json({ ok: true, records: data || [] });
    }

    if (action === "leave_create") {
      let replacesLeaveId: string | null = null;
      if (leave.replaces_leave_id) {
        const { data: original } = await supabase.from("leave_requests")
          .select("teacher_id, status, leave_type").eq("id", leave.replaces_leave_id).maybeSingle();
        if (!original || original.teacher_id !== teacherId) throw new Error("只有本人可以更改自己的假單");
        if (original.status !== "approved") throw new Error("只有已核准的假單可以申請更改");
        if (original.leave_type !== leave.leave_type) throw new Error("申請更改不能換假別，請另外送一張新的假單");
        replacesLeaveId = leave.replaces_leave_id;
      }
      const { error } = await supabase.from("leave_requests").insert({
        replaces_leave_id: replacesLeaveId,
        teacher_id: teacherId,
        leave_type: leave.leave_type,
        start_date: leave.start_date,
        end_date: leave.end_date,
        days: leave.days,
        reason: leave.reason,
        signature: leave.signature,
        handover_teacher_id: leave.handover_teacher_id,
        early_leave_minutes: leave.early_leave_minutes,
        early_leave_deduct_note: leave.early_leave_deduct_note,
        leave_start_time: leave.leave_start_time,
        leave_end_time: leave.leave_end_time,
      });
      if (error) throw error;
      return json({ ok: true });
    }

    if (action === "leave_my_pending") {
      const { data, error } = await supabase.from("leave_requests")
        .select("id, leave_type, start_date, end_date, days, reason, early_leave_minutes, leave_start_time, leave_end_time, created_at, replaces_leave_id")
        .eq("teacher_id", teacherId).eq("status", "pending")
        .order("created_at", { ascending: false });
      if (error) throw error;
      // 更改申請要一起帶出原假單內容，畫面才看得出「從哪天改到哪天」
      const originalIds = (data || []).map((r) => r.replaces_leave_id).filter(Boolean);
      const { data: originals, error: originalError } = originalIds.length
        ? await supabase.from("leave_requests").select("id, start_date, end_date, days, early_leave_minutes, leave_start_time, leave_end_time").in("id", originalIds)
        : { data: [], error: null };
      if (originalError) throw originalError;
      const originalById = new Map((originals || []).map((r) => [r.id, r]));
      return json({ ok: true, records: (data || []).map((r) => ({ ...r, original: r.replaces_leave_id ? originalById.get(r.replaces_leave_id) || null : null })) });
    }

    if (action === "leave_cancel") {
      const { data: existing } = await supabase.from("leave_requests").select("teacher_id, status").eq("id", id).maybeSingle();
      if (!existing || existing.teacher_id !== teacherId) throw new Error("只有本人可以撤回自己的假單");
      if (existing.status !== "pending") throw new Error("只有待審核中的假單可以撤回，已核准/已駁回的無法撤回");
      const { error } = await supabase.from("leave_requests").update({ status: "withdrawn" }).eq("id", id);
      if (error) throw error;
      return json({ ok: true });
    }

    if (action === "handover_list") {
      const { data, error } = await supabase.from("leave_requests")
        .select("id, teacher_id, handover_teacher_id, leave_type, start_date, end_date, handover_admin_items, handover_classroom_items, handover_leaver_signature, handover_filled_at, handover_admin_result, handover_classroom_result, handover_teacher_signature, handover_confirmed_at, teachers!leave_requests_teacher_id_fkey(name), handover_teacher:teachers!leave_requests_handover_teacher_id_fkey(name)")
        .eq("status", "approved").in("leave_type", ["特休", "事假", "育嬰留職停薪（以日申請）", "原住民歲時祭儀假"]).not("handover_teacher_id", "is", null)
        .gte("end_date", body.cutoffKey).order("start_date");
      if (error) throw error;
      return json({ ok: true, records: data || [] });
    }

    if (action === "handover_fill") {
      const { data: existing } = await supabase.from("leave_requests").select("teacher_id").eq("id", id).maybeSingle();
      if (!existing || existing.teacher_id !== teacherId) throw new Error("只有請假本人可以填寫交接單");
      const { error } = await supabase.from("leave_requests").update({
        handover_admin_items: body.adminItems || null,
        handover_classroom_items: body.classroomItems || null,
        handover_leaver_signature: body.signature,
        handover_filled_at: new Date().toISOString(),
      }).eq("id", id);
      if (error) throw error;
      return json({ ok: true });
    }

    if (action === "handover_confirm") {
      const { data: existing } = await supabase.from("leave_requests").select("handover_teacher_id").eq("id", id).maybeSingle();
      if (!existing || existing.handover_teacher_id !== teacherId) throw new Error("只有代理人可以確認交接單");
      const { error } = await supabase.from("leave_requests").update({
        handover_admin_result: body.adminResult || null,
        handover_classroom_result: body.classroomResult || null,
        handover_teacher_signature: body.signature,
        handover_confirmed_at: new Date().toISOString(),
      }).eq("id", id);
      if (error) throw error;
      return json({ ok: true });
    }

    if (action === "daily_summary_check_sent") {
      const { data, error } = await supabase.from("daily_summary_sent").select("sent_date").eq("slot", slot).maybeSingle();
      if (error) throw error;
      return json({ ok: true, sentDate: data?.sent_date || null });
    }

    if (action === "daily_summary_mark_sent") {
      const { error } = await supabase.from("daily_summary_sent").upsert({ slot, sent_date: date }, { onConflict: "slot" });
      if (error) throw error;
      return json({ ok: true });
    }

    // 薪資單簽收：跨到薪資系統那個專案查「這位老師目前有沒有待簽名的薪資單」。
    // 用姓名比對（跟薪資系統那邊的 employees.name 是同一套姓名），伺服器對伺服器呼叫，瀏覽器端不會直接碰到薪資系統的 API。
    if (action === "payslip_check") {
      try {
        const res = await fetch("https://vicbgttehkqeqhyvtlet.supabase.co/functions/v1/payslip-for-teacher", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "Authorization": "Bearer sb_publishable_N4DH8txPq9dc9naOPk_Qmg_qEbEcXVM",
          },
          body: JSON.stringify({ name: teacher.name }),
        });
        const result = await res.json().catch(() => ({}));
        if (!res.ok || result.error) throw new Error(result.error || "查詢失敗");
        return json({ ok: true, hasPending: !!result.hasPending, token: result.token || null, yearRoc: result.yearRoc || null, month: result.month || null });
      } catch (err) {
        console.error("payslip_check error:", err);
        return json({ ok: true, hasPending: false });
      }
    }

    return json({ error: "unknown action" }, 400);
  } catch (err) {
    console.error("teacher-self-api error:", err);
    const message = err instanceof Error ? err.message : (err as any)?.message || JSON.stringify(err);
    return json({ error: message }, 500);
  }
});
