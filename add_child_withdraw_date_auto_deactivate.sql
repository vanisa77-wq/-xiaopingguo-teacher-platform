-- ============================================================
-- 幼兒預約離校：children.withdraw_date 填「最後就讀日」，
-- 每天台灣時間 00:05 自動把最後就讀日已過的幼兒設為停用（is_active=false）
-- 需要 pg_cron 擴充（本檔會自動啟用）
-- 用法：update children set withdraw_date='2026-10-31' where id='...';
-- ============================================================

create extension if not exists pg_cron;

alter table public.children add column if not exists withdraw_date date;
comment on column public.children.withdraw_date is '最後就讀日；隔天起由排程自動停用';

create or replace function public.deactivate_withdrawn_children()
returns void
language sql
security definer
set search_path = public
as $$
  update public.children
     set is_active = false
   where is_active
     and withdraw_date is not null
     and withdraw_date < (now() at time zone 'Asia/Taipei')::date;
$$;

revoke all on function public.deactivate_withdrawn_children() from public, anon, authenticated;

select cron.schedule(
  'deactivate-withdrawn-children',
  '5 16 * * *',  -- UTC 16:05 = 台灣時間隔天 00:05
  $$select public.deactivate_withdrawn_children();$$
);

-- 草原組 邢智鈞：就讀至 115/10/31，11 月起畢業離校
update public.children set withdraw_date = '2026-10-31' where id = '358257ab-b35c-49d3-8b82-f4124e6a9276';
