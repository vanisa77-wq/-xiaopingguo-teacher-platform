// 家長端身分驗證與資料存取：家長專用 LINE 官方帳號／LIFF 尚未申請完成前，
// 先用「測試身分」（前端自行產生、存在 localStorage 的一組字串）代替真正驗證過的 LINE userId，
// 讓畫面與資料流程可以先完整測試。等家長專用 LIFF Channel 申請好之後，
// 要把 testUserId 這條路徑整個換成跟 teacher-auth 一樣的 verifyLineIdToken(idToken) 驗證，不能留在正式環境。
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
    const { action, testUserId, bindingCode, relation, displayName, childId, date, medication, signatureName, homePoop, homeMilk } = await req.json();
    // TODO：家長 LIFF Channel 申請完成後，這裡要改成跟 teacher-auth 一樣，
    // 用 idToken 呼叫 LINE 的 /oauth2/v2.1/verify 換成驗證過的 lineUserId，不能再信任前端傳來的 testUserId。
    if (!testUserId) throw new Error("缺少身分資訊（測試模式）");
    const lineUserId = String(testUserId);

    async function guardiansForUser() {
      const { data, error } = await supabase.from("guardians")
        .select("id, child_id, relation, display_name, children(id, name, class_id, is_active)")
        .eq("line_user_id", lineUserId).eq("active", true);
      if (error) throw error;
      return (data || []).filter((g: any) => g.children && g.children.is_active);
    }

    async function assertGuardianOwnsChild(childIdToCheck: string) {
      const { data } = await supabase.from("guardians")
        .select("id").eq("line_user_id", lineUserId).eq("child_id", childIdToCheck).eq("active", true).maybeSingle();
      if (!data) throw new Error("這個帳號沒有這個孩子的權限");
    }

    if (action === "whoami") {
      const guardians = await guardiansForUser();
      return json({
        ok: true,
        guardians: guardians.map((g: any) => ({ id: g.id, relation: g.relation, displayName: g.display_name, child: { id: g.children.id, name: g.children.name } })),
      });
    }

    if (action === "bind") {
      if (!bindingCode) throw new Error("請輸入孩子的綁定碼");
      const { data: child } = await supabase.from("children")
        .select("id, name, is_active").eq("binding_code", String(bindingCode).trim()).maybeSingle();
      if (!child || !child.is_active) throw new Error("綁定碼不正確，請向老師或主任確認");
      const { data: existing } = await supabase.from("guardians")
        .select("id").eq("line_user_id", lineUserId).eq("child_id", child.id).maybeSingle();
      if (existing) {
        const { error } = await supabase.from("guardians")
          .update({ relation: relation || null, display_name: displayName || null, active: true }).eq("id", existing.id);
        if (error) throw error;
      } else {
        const { error } = await supabase.from("guardians").insert({
          child_id: child.id, line_user_id: lineUserId, relation: relation || null, display_name: displayName || null, active: true,
        });
        if (error) throw error;
      }
      return json({ ok: true, child: { id: child.id, name: child.name } });
    }

    if (action === "get_medication") {
      if (!childId || !date) throw new Error("缺少孩子或日期");
      await assertGuardianOwnsChild(childId);
      const { data, error } = await supabase.from("daily_records")
        .select("medication, med_consent_at").eq("child_id", childId).eq("record_date", date).maybeSingle();
      if (error) throw error;
      return json({ ok: true, medication: data?.medication || null, medConsentAt: data?.med_consent_at || null });
    }

    if (action === "submit_medication") {
      if (!childId || !date) throw new Error("缺少孩子或日期");
      if (!signatureName || !signatureName.trim()) throw new Error("請簽名（填寫中文全名）");
      await assertGuardianOwnsChild(childId);
      const med_consent_at = new Date().toISOString();
      const medicationToSave = { ...(medication || {}), signature_name: signatureName.trim() };
      const { data: existing } = await supabase.from("daily_records")
        .select("id").eq("child_id", childId).eq("record_date", date).maybeSingle();
      if (existing) {
        const { error } = await supabase.from("daily_records")
          .update({ medication: medicationToSave, med_consent_at }).eq("id", existing.id);
        if (error) throw error;
      } else {
        const { error } = await supabase.from("daily_records")
          .insert({ child_id: childId, record_date: date, medication: medicationToSave, med_consent_at });
        if (error) throw error;
      }
      return json({ ok: true, medConsentAt: med_consent_at });
    }

    if (action === "get_home_records") {
      if (!childId || !date) throw new Error("缺少孩子或日期");
      await assertGuardianOwnsChild(childId);
      const { data, error } = await supabase.from("daily_records")
        .select("home_poop, home_milk").eq("child_id", childId).eq("record_date", date).maybeSingle();
      if (error) throw error;
      return json({ ok: true, homePoop: data?.home_poop || null, homeMilk: data?.home_milk || null });
    }

    if (action === "submit_home_records") {
      if (!childId || !date) throw new Error("缺少孩子或日期");
      await assertGuardianOwnsChild(childId);
      const { data: existing } = await supabase.from("daily_records")
        .select("id").eq("child_id", childId).eq("record_date", date).maybeSingle();
      if (existing) {
        const { error } = await supabase.from("daily_records")
          .update({ home_poop: homePoop || null, home_milk: homeMilk || null }).eq("id", existing.id);
        if (error) throw error;
      } else {
        const { error } = await supabase.from("daily_records")
          .insert({ child_id: childId, record_date: date, home_poop: homePoop || null, home_milk: homeMilk || null });
        if (error) throw error;
      }
      return json({ ok: true });
    }

    return json({ error: "unknown action" }, 400);
  } catch (err) {
    console.error("guardian-api error:", err);
    const message = err instanceof Error ? err.message : (err as any)?.message || JSON.stringify(err);
    return json({ error: message }, 500);
  }
});
