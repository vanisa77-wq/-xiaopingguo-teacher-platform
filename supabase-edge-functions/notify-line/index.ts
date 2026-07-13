// 由老師行政平台呼叫，透過官方帳號主動推播訊息到「小蘋果smithapple」群組。
// 不管老師是從群組、官方帳號一對一聊天、或其他地方打開網站，都保證送得到群組，
// 而且這則訊息會留在 LINE Official Account Manager 的聊天室紀錄裡，方便主任查看。
import { createClient } from "jsr:@supabase/supabase-js@2";

const LINE_CHANNEL_ACCESS_TOKEN = Deno.env.get("LINE_CHANNEL_ACCESS_TOKEN")!;
const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });

  try {
    const { text } = await req.json();
    if (!text) {
      return new Response(JSON.stringify({ error: "text is required" }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);
    const { data, error } = await supabase
      .from("app_settings")
      .select("value")
      .eq("key", "line_group_id")
      .maybeSingle();

    if (error || !data?.value) {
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
      body: JSON.stringify({ to: data.value, messages: [{ type: "text", text }] }),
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
    console.error("notify-line error:", err);
    return new Response(JSON.stringify({ error: String(err) }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
