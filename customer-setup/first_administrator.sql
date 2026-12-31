-- StockWise: make the first Administrator
--
-- 1. First add the user in Supabase: Authentication > Users > Add user, with the
--    customer's email address.
-- 2. Put the same email address between the quotes below.
-- 3. Run all of it in the SQL Editor, after setup.sql.
--
-- The Administrator adds all other users in the app: Settings > Users.

do $$
declare
  v_email text := 'PUT-THE-EMAIL-HERE';
  v_id uuid;
begin
  select id into v_id from auth.users where lower(email) = lower(trim(v_email));

  if v_id is null then
    raise exception 'There is no user with the email address "%". Add the user under Authentication > Users first.', v_email;
  end if;

  -- Without a username the app shows it as "Administrator email account", and
  -- nobody can delete or switch off this account in the app by mistake
  insert into public.stockwise_user_roles (user_id, username, role, is_active)
  values (v_id, null, 'administrator', true)
  on conflict (user_id) do update set role = 'administrator', is_active = true;
end
$$;

select u.email, r.role, r.is_active
from public.stockwise_user_roles r
join auth.users u on u.id = r.user_id
order by r.created_at;
