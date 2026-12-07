-- ============================================================
-- 全校出缺勤「代發到群組」：每天只發一次的發送權
-- 由老師在群組打開的平台用 liff.sendMessages() 以老師本人身分發出，不扣官方帳號訊息額度。
-- claim_daily_summary_slot()：原子性搶下今天的發送權（daily_summary_sent，slot = attendance_group），
-- 兩位老師同時點完名也只會有一人發出。只允許 service_role（class-api）呼叫。
-- ============================================================
create or replace function public.claim_daily_summary_slot(p_slot text, p_date date)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare claimed boolean := false;
begin
  insert into daily_summary_sent (slot, sent_date, updated_at)
  values (p_slot, p_date, now())
  on conflict (slot) do update
    set sent_date = excluded.sent_date, updated_at = now()
    where daily_summary_sent.sent_date is distinct from excluded.sent_date
  returning true into claimed;
  return coalesce(claimed, false);
end;
$$;
revoke all on function public.claim_daily_summary_slot(text, date) from public, anon, authenticated;
grant execute on function public.claim_daily_summary_slot(text, date) to service_role;
