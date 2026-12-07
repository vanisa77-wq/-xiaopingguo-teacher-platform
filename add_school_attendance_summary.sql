-- ============================================================
-- 全校出缺勤統計：school_attendance_summary(日期)
-- 給 LINE 官方帳號關鍵字回覆（line-webhook）與行政平台主任卡片（class-api）共用，
-- 兩邊數字保證一致。每次查詢都即時計算，老師事後把「未到」改成「全到」，
-- 下次查詢就會是最新狀態（roll_call_records 每位幼兒每天只有一筆，改狀態即覆蓋）。
--
-- 計算規則（只算在園幼兒 + 啟用中班級）：
--   已到 = 全到 + 晚到 + 提早接回
--   未到 = 點名標「未到」
--   事假 / 病假 = 點名標記；若還沒點名但幼兒請假看板已登記，也算進請假
--   未點名 = 今天還沒有點名紀錄、也沒有請假登記
-- 只允許 service_role（Edge Function）呼叫，不開放前端 anon 直連。
-- ============================================================
create or replace function public.school_attendance_summary(p_date date)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  with kids as (
    select ch.id, ch.name, ch.seq_no, cl.id as class_id, cl.name as class_name,
           coalesce(array_position(array['貝比兔','寶貝熊','花園組','小瓢蟲','小蜜蜂','草原組'], cl.name), 99) as class_order,
           r.status as roll_status,
           (select l.leave_type from child_leave_requests l
             where l.child_id = ch.id and l.start_date <= p_date and l.end_date >= p_date
             order by l.created_at desc limit 1) as leave_type
    from children ch
    join classes cl on cl.id = ch.class_id and cl.is_active
    left join roll_call_records r on r.child_id = ch.id and r.roll_date = p_date
    where ch.is_active
  ),
  k as (
    select *,
      case
        when roll_status in ('全到','晚到','提早接回') then '已到'
        when roll_status = '未到' then '未到'
        when roll_status in ('事假','病假') then roll_status
        when roll_status is null and leave_type is not null then
          case when leave_type like '%病%' then '病假' else '事假' end
        else '未點名'
      end as bucket
    from kids
  ),
  per_class as (
    select class_name, class_order,
      count(*) as total,
      count(*) filter (where bucket = '已到') as present,
      count(*) filter (where roll_status = '晚到') as late,
      count(*) filter (where roll_status = '提早接回') as early_pickup,
      count(*) filter (where bucket = '未到') as absent,
      count(*) filter (where bucket = '事假') as personal_leave,
      count(*) filter (where bucket = '病假') as sick_leave,
      count(*) filter (where bucket = '未點名') as unmarked,
      coalesce(jsonb_agg(name order by seq_no) filter (where bucket = '未到'), '[]') as absent_names,
      coalesce(jsonb_agg(name || '（' || bucket || '）' order by seq_no) filter (where bucket in ('事假','病假')), '[]') as leave_names,
      coalesce(jsonb_agg(name order by seq_no) filter (where bucket = '未點名'), '[]') as unmarked_names
    from k
    group by class_name, class_order
  )
  select jsonb_build_object(
    'date', p_date,
    'classes', coalesce((select jsonb_agg(to_jsonb(pc) - 'class_order' order by class_order, class_name) from per_class pc), '[]')
  );
$$;

revoke all on function public.school_attendance_summary(date) from public, anon, authenticated;
grant execute on function public.school_attendance_summary(date) to service_role;
