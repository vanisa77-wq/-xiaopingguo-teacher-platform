-- 補上主任（authenticated）讀取老師名單的權限
-- 原本 teachers 表只開放 anon 身分讀取（給老師端下拉選單用），
-- 主任登入後是 authenticated 身分，之前沒有對應的 select 政策，導致主任登入後反而讀不到老師名單。
create policy "teachers_select_authenticated"
  on teachers for select
  to authenticated
  using (true);
