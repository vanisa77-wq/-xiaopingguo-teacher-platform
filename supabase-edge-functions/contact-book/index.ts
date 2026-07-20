// 電子聯絡簿：daily_records 這張表對 anon 完全鎖死（不開放任何 RLS 政策），
// 所有讀寫都要經過這支 Edge Function，用 service_role 存取，並在這裡做基本的身分檢查。
// 目前先實作「老師端：幼兒身體狀況（症狀）」需要的兩個動作，其餘（排便/奶量/體溫/用藥/家長端）之後陸續補上。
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
    const { action, idToken, classId, childId, date, checked, slot, time, temp, entryId, cc, drankCc, durationMinutes, amount, texture, color, pants, tops, otherText } = await req.json();
    if (!idToken) throw new Error("缺少登入驗證資訊");
    const lineUserId = await verifyLineIdToken(idToken);
    const { data: caller } = await supabase.from("teachers").select("id, is_active").eq("line_user_id", lineUserId).maybeSingle();
    if (!caller || !caller.is_active) throw new Error("老師身分無效");
    const teacherId = caller.id;

    // 老師身分檢查：teacherId 必須是有效在職老師，且該老師確實負責這個班級（主任例外，可跨班級記錄）
    async function assertTeacherOwnsClass(classIdToCheck: string) {
      const { data: teacher } = await supabase.from("teachers").select("id, is_active, is_director").eq("id", teacherId).maybeSingle();
      if (!teacher || !teacher.is_active) throw new Error("老師身分無效");
      if (teacher.is_director) return;
      const { data: cls } = await supabase.from("classes").select("teacher_ids").eq("id", classIdToCheck).maybeSingle();
      if (!cls || !(cls.teacher_ids || []).includes(teacherId)) throw new Error("這個老師沒有這個班級的權限");
    }

    if (action === "get_today_symptoms") {
      await assertTeacherOwnsClass(classId);
      const { data: kids, error: kidsError } = await supabase.from("children").select("id").eq("class_id", classId);
      if (kidsError) throw kidsError;
      const childIds = (kids || []).map((k: any) => k.id);
      if (!childIds.length) return json({ ok: true, records: [] });
      const { data, error } = await supabase.from("daily_records")
        .select("child_id, symptoms, temps, school_milks, school_poops, bring_items")
        .eq("record_date", date)
        .in("child_id", childIds);
      if (error) throw error;
      return json({ ok: true, records: data || [] });
    }

    if (action === "update_symptoms") {
      await assertTeacherOwnsClass(classId);
      const { data: existing } = await supabase.from("daily_records")
        .select("id").eq("child_id", childId).eq("record_date", date).maybeSingle();
      const symptoms = { good: !checked || checked.length === 0, checked: checked || [] };
      if (existing) {
        const { error } = await supabase.from("daily_records")
          .update({ symptoms, teacher_id: teacherId }).eq("id", existing.id);
        if (error) throw error;
      } else {
        const { error } = await supabase.from("daily_records")
          .insert({ child_id: childId, record_date: date, symptoms, teacher_id: teacherId });
        if (error) throw error;
      }
      return json({ ok: true });
    }

    function recomputeHighFlag(temps: any) {
      return ["morning", "noon", "afternoon"].some((s) =>
        Array.isArray(temps[s]) && temps[s].some((e: any) => Number(e.temp) >= 37.5)
      );
    }

    async function saveTemps(temps: any) {
      temps.high_flag = recomputeHighFlag(temps);
      const { data: existing } = await supabase.from("daily_records")
        .select("id").eq("child_id", childId).eq("record_date", date).maybeSingle();
      if (existing) {
        const { error } = await supabase.from("daily_records")
          .update({ temps, teacher_id: teacherId }).eq("id", existing.id);
        if (error) throw error;
      } else {
        const { error } = await supabase.from("daily_records")
          .insert({ child_id: childId, record_date: date, temps, teacher_id: teacherId });
        if (error) throw error;
      }
      return temps;
    }

    if (action === "add_temp") {
      await assertTeacherOwnsClass(classId);
      const { data: existing } = await supabase.from("daily_records")
        .select("id, temps").eq("child_id", childId).eq("record_date", date).maybeSingle();
      const temps = { ...(existing?.temps || {}) };
      const list = Array.isArray(temps[slot]) ? [...temps[slot]] : [];
      const entry = { id: crypto.randomUUID(), time: time || null, temp: Number(temp) };
      list.push(entry);
      temps[slot] = list;
      const saved = await saveTemps(temps);
      return json({ ok: true, entry, highFlag: saved.high_flag });
    }

    if (action === "update_temp") {
      await assertTeacherOwnsClass(classId);
      const { data: existing } = await supabase.from("daily_records")
        .select("id, temps").eq("child_id", childId).eq("record_date", date).maybeSingle();
      const temps = { ...(existing?.temps || {}) };
      const list = Array.isArray(temps[slot]) ? [...temps[slot]] : [];
      const idx = list.findIndex((e: any) => e.id === entryId);
      if (idx === -1) throw new Error("找不到這筆記錄");
      list[idx] = { ...list[idx], time: time || null, temp: Number(temp) };
      temps[slot] = list;
      const saved = await saveTemps(temps);
      return json({ ok: true, highFlag: saved.high_flag });
    }

    if (action === "delete_temp") {
      await assertTeacherOwnsClass(classId);
      const { data: existing } = await supabase.from("daily_records")
        .select("id, temps").eq("child_id", childId).eq("record_date", date).maybeSingle();
      const temps = { ...(existing?.temps || {}) };
      const list = Array.isArray(temps[slot]) ? temps[slot] : [];
      temps[slot] = list.filter((e: any) => e.id !== entryId);
      const saved = await saveTemps(temps);
      return json({ ok: true, highFlag: saved.high_flag });
    }

    async function saveMilks(childIdToSave: string, school_milks: any[]) {
      const { data: existing } = await supabase.from("daily_records")
        .select("id").eq("child_id", childIdToSave).eq("record_date", date).maybeSingle();
      if (existing) {
        const { error } = await supabase.from("daily_records")
          .update({ school_milks, teacher_id: teacherId }).eq("id", existing.id);
        if (error) throw error;
      } else {
        const { error } = await supabase.from("daily_records")
          .insert({ child_id: childIdToSave, record_date: date, school_milks, teacher_id: teacherId });
        if (error) throw error;
      }
    }

    if (action === "add_milk") {
      await assertTeacherOwnsClass(classId);
      const { data: existing } = await supabase.from("daily_records")
        .select("id, school_milks").eq("child_id", childId).eq("record_date", date).maybeSingle();
      const list = Array.isArray(existing?.school_milks) ? [...existing!.school_milks] : [];
      if (list.length >= 3) throw new Error("在校奶量最多只能記錄 3 筆");
      const entry = {
        id: crypto.randomUUID(),
        slot: slot || null,
        time: time || null,
        cc: cc != null && cc !== "" ? Number(cc) : null,
        drank_cc: drankCc != null && drankCc !== "" ? Number(drankCc) : null,
        duration_minutes: durationMinutes != null && durationMinutes !== "" ? Number(durationMinutes) : null,
      };
      list.push(entry);
      await saveMilks(childId, list);
      return json({ ok: true, entry });
    }

    if (action === "update_milk") {
      await assertTeacherOwnsClass(classId);
      const { data: existing } = await supabase.from("daily_records")
        .select("id, school_milks").eq("child_id", childId).eq("record_date", date).maybeSingle();
      const list = Array.isArray(existing?.school_milks) ? [...existing!.school_milks] : [];
      const idx = list.findIndex((e: any) => e.id === entryId);
      if (idx === -1) throw new Error("找不到這筆記錄");
      list[idx] = {
        ...list[idx],
        slot: slot || list[idx].slot || null,
        time: time || null,
        cc: cc != null && cc !== "" ? Number(cc) : null,
        drank_cc: drankCc != null && drankCc !== "" ? Number(drankCc) : null,
        duration_minutes: durationMinutes != null && durationMinutes !== "" ? Number(durationMinutes) : null,
      };
      await saveMilks(childId, list);
      return json({ ok: true });
    }

    if (action === "delete_milk") {
      await assertTeacherOwnsClass(classId);
      const { data: existing } = await supabase.from("daily_records")
        .select("id, school_milks").eq("child_id", childId).eq("record_date", date).maybeSingle();
      const list = Array.isArray(existing?.school_milks) ? existing!.school_milks : [];
      await saveMilks(childId, list.filter((e: any) => e.id !== entryId));
      return json({ ok: true });
    }

    async function savePoops(childIdToSave: string, school_poops: any[]) {
      const { data: existing } = await supabase.from("daily_records")
        .select("id").eq("child_id", childIdToSave).eq("record_date", date).maybeSingle();
      if (existing) {
        const { error } = await supabase.from("daily_records")
          .update({ school_poops, teacher_id: teacherId }).eq("id", existing.id);
        if (error) throw error;
      } else {
        const { error } = await supabase.from("daily_records")
          .insert({ child_id: childIdToSave, record_date: date, school_poops, teacher_id: teacherId });
        if (error) throw error;
      }
    }

    if (action === "add_poop") {
      await assertTeacherOwnsClass(classId);
      const { data: existing } = await supabase.from("daily_records")
        .select("id, school_poops").eq("child_id", childId).eq("record_date", date).maybeSingle();
      const list = Array.isArray(existing?.school_poops) ? [...existing!.school_poops] : [];
      if (list.length >= 3) throw new Error("在校排便最多只能記錄 3 筆");
      const entry = {
        id: crypto.randomUUID(),
        slot: slot || null,
        time: time || null,
        amount: amount || null,
        texture: texture || null,
        color: color || null,
      };
      list.push(entry);
      await savePoops(childId, list);
      return json({ ok: true, entry });
    }

    if (action === "update_poop") {
      await assertTeacherOwnsClass(classId);
      const { data: existing } = await supabase.from("daily_records")
        .select("id, school_poops").eq("child_id", childId).eq("record_date", date).maybeSingle();
      const list = Array.isArray(existing?.school_poops) ? [...existing!.school_poops] : [];
      const idx = list.findIndex((e: any) => e.id === entryId);
      if (idx === -1) throw new Error("找不到這筆記錄");
      list[idx] = {
        ...list[idx],
        slot: slot || list[idx].slot || null,
        time: time || null,
        amount: amount || null,
        texture: texture || null,
        color: color || null,
      };
      await savePoops(childId, list);
      return json({ ok: true });
    }

    if (action === "delete_poop") {
      await assertTeacherOwnsClass(classId);
      const { data: existing } = await supabase.from("daily_records")
        .select("id, school_poops").eq("child_id", childId).eq("record_date", date).maybeSingle();
      const list = Array.isArray(existing?.school_poops) ? existing!.school_poops : [];
      await savePoops(childId, list.filter((e: any) => e.id !== entryId));
      return json({ ok: true });
    }

    if (action === "update_bring_items") {
      await assertTeacherOwnsClass(classId);
      const { data: existing } = await supabase.from("daily_records")
        .select("id").eq("child_id", childId).eq("record_date", date).maybeSingle();
      const bring_items = {
        items: checked || [],
        pants: pants != null && pants !== "" ? Number(pants) : null,
        tops: tops != null && tops !== "" ? Number(tops) : null,
        other: otherText || null,
      };
      if (existing) {
        const { error } = await supabase.from("daily_records")
          .update({ bring_items, teacher_id: teacherId }).eq("id", existing.id);
        if (error) throw error;
      } else {
        const { error } = await supabase.from("daily_records")
          .insert({ child_id: childId, record_date: date, bring_items, teacher_id: teacherId });
        if (error) throw error;
      }
      return json({ ok: true });
    }

    return json({ error: "unknown action" }, 400);
  } catch (err) {
    console.error("contact-book error:", err);
    const message = err instanceof Error ? err.message : (err as any)?.message || JSON.stringify(err);
    return json({ error: message }, 500);
  }
});
