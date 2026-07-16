// 電子聯絡簿：daily_records 這張表對 anon 完全鎖死（不開放任何 RLS 政策），
// 所有讀寫都要經過這支 Edge Function，用 service_role 存取，並在這裡做基本的身分檢查。
// 目前先實作「老師端：幼兒身體狀況（症狀）」需要的兩個動作，其餘（排便/奶量/體溫/用藥/家長端）之後陸續補上。
import { createClient } from "jsr:@supabase/supabase-js@2";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });

  try {
    const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);
    const { action, teacherId, classId, childId, date, checked } = await req.json();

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
        .select("child_id, symptoms")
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

    return json({ error: "unknown action" }, 400);
  } catch (err) {
    console.error("contact-book error:", err);
    const message = err instanceof Error ? err.message : (err as any)?.message || JSON.stringify(err);
    return json({ error: message }, 500);
  }
});
