select has_table_privilege('anon', 'leave_requests', 'INSERT') as anon_can_insert,
       has_table_privilege('authenticated', 'leave_requests', 'SELECT') as authenticated_can_select;
