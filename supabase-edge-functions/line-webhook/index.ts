// LINE Messaging API webhook
// 用途：當「小蘋果smithapple」群組裡有任何事件（例如有人傳訊息、機器人被加入群組）發生時，
// LINE 會呼叫這個網址，我們從事件裡讀出 groupId 存起來，之後 notify-line 才知道要推播到哪個群組。
import { createClient } from "jsr:@supabase/supabase-js@2";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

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
    }
    return new Response("OK", { status: 200 });
  } catch (err) {
    console.error("line-webhook error:", err);
    // 一律回 200，避免 LINE 因為我們這邊出錯而一直重送
    return new Response("OK", { status: 200 });
  }
});
