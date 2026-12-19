-- Local hardening migration. Review and apply only in a restored test project first.

create or replace function public.is_active_user()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.profiles
    where id = auth.uid() and active
  );
$$;

revoke all on function public.is_active_user() from public, anon;
grant execute on function public.is_active_user() to authenticated;

drop policy if exists profiles_read_authenticated on public.profiles;
create policy profiles_read_authenticated on public.profiles
  for select to authenticated
  using (public.is_active_user() and (active or id = auth.uid() or public.is_owner()));

drop policy if exists settings_read_authenticated on public.app_settings;
create policy settings_read_authenticated on public.app_settings
  for select to authenticated using (public.is_active_user());
drop policy if exists settings_owner_write on public.app_settings;
create policy settings_owner_write on public.app_settings
  for all to authenticated
  using (public.is_active_user() and public.is_owner())
  with check (public.is_active_user() and public.is_owner());

drop policy if exists catalog_read_authenticated on public.categories;
create policy catalog_read_authenticated on public.categories
  for select to authenticated using (public.is_active_user());

drop policy if exists products_read_authenticated on public.products;
create policy products_read_authenticated on public.products
  for select to authenticated using (public.is_active_user() and (active or public.is_owner()));
drop policy if exists products_owner_write on public.products;
create policy products_owner_write on public.products
  for all to authenticated
  using (public.is_active_user() and public.is_owner())
  with check (public.is_active_user() and public.is_owner());

drop policy if exists prices_read_authenticated on public.product_price_history;
create policy prices_read_authenticated on public.product_price_history
  for select to authenticated using (public.is_active_user());
drop policy if exists costs_owner_read on public.product_cost_history;
create policy costs_owner_read on public.product_cost_history
  for select to authenticated using (public.is_active_user() and public.is_owner());

drop policy if exists rates_read_authenticated on public.exchange_rates;
create policy rates_read_authenticated on public.exchange_rates
  for select to authenticated using (public.is_active_user());
drop policy if exists rates_owner_write on public.exchange_rates;
create policy rates_owner_write on public.exchange_rates
  for all to authenticated
  using (public.is_active_user() and public.is_owner())
  with check (public.is_active_user() and public.is_owner());

drop policy if exists shifts_read_authenticated on public.cashier_shifts;
create policy shifts_read_authenticated on public.cashier_shifts
  for select to authenticated
  using (public.is_active_user() and (cashier_id = auth.uid() or public.is_owner()));

drop policy if exists customers_read_authenticated on public.customers;
drop policy if exists customers_read_active_authenticated on public.customers;
create policy customers_read_active_authenticated on public.customers
  for select to authenticated using (public.is_active_user());

drop policy if exists sales_read_authenticated on public.sales;
create policy sales_read_authenticated on public.sales
  for select to authenticated
  using (public.is_active_user() and (cashier_id = auth.uid() or public.is_owner()));

drop policy if exists sale_items_read_authenticated on public.sale_items;
create policy sale_items_read_authenticated on public.sale_items
  for select to authenticated
  using (
    public.is_active_user()
    and exists (
      select 1 from public.sales s
      where s.id = sale_id and (s.cashier_id = auth.uid() or public.is_owner())
    )
  );

drop policy if exists sale_payments_read_authenticated on public.sale_payments;
create policy sale_payments_read_authenticated on public.sale_payments
  for select to authenticated
  using (
    public.is_active_user()
    and exists (
      select 1 from public.sales s
      where s.id = sale_id and (s.cashier_id = auth.uid() or public.is_owner())
    )
  );

drop policy if exists credit_notes_read_authenticated on public.credit_notes;
create policy credit_notes_read_authenticated on public.credit_notes
  for select to authenticated
  using (public.is_active_user() and (issued_by = auth.uid() or public.is_owner()));

drop policy if exists credit_balances_read_authenticated on public.credit_note_payments;
create policy credit_balances_read_authenticated on public.credit_note_payments
  for select to authenticated
  using (public.is_active_user() and (cashier_id = auth.uid() or public.is_owner()));

drop policy if exists inventory_read_authenticated on public.inventory_movements;
create policy inventory_read_authenticated on public.inventory_movements
  for select to authenticated
  using (
    public.is_active_user()
    and (
      public.is_owner()
      or exists (
        select 1 from public.products p
        where p.id = product_id and p.active
      )
    )
  );

drop policy if exists partial_closures_read_authenticated on public.partial_closures;
create policy partial_closures_read_authenticated on public.partial_closures
  for select to authenticated
  using (public.is_active_user() and (created_by = auth.uid() or public.is_owner()));
drop policy if exists distributions_read_authenticated on public.shift_distributions;
create policy distributions_read_authenticated on public.shift_distributions
  for select to authenticated using (public.is_active_user() and public.is_owner());

drop policy if exists suppliers_owner_access on public.suppliers;
create policy suppliers_owner_access on public.suppliers
  for all to authenticated
  using (public.is_active_user() and public.is_owner())
  with check (public.is_active_user() and public.is_owner());

drop policy if exists user_avatars_read_own on storage.objects;
create policy user_avatars_read_own on storage.objects
  for select to authenticated
  using (
    public.is_active_user()
    and bucket_id = 'user-avatars'
    and (storage.foldername(name))[1] = (select auth.uid()::text)
  );
drop policy if exists user_avatars_insert_own on storage.objects;
create policy user_avatars_insert_own on storage.objects
  for insert to authenticated
  with check (
    public.is_active_user()
    and bucket_id = 'user-avatars'
    and (storage.foldername(name))[1] = (select auth.uid()::text)
  );
drop policy if exists user_avatars_update_own on storage.objects;
create policy user_avatars_update_own on storage.objects
  for update to authenticated
  using (
    public.is_active_user()
    and bucket_id = 'user-avatars'
    and (storage.foldername(name))[1] = (select auth.uid()::text)
  )
  with check (
    public.is_active_user()
    and bucket_id = 'user-avatars'
    and (storage.foldername(name))[1] = (select auth.uid()::text)
  );
drop policy if exists user_avatars_delete_own on storage.objects;
create policy user_avatars_delete_own on storage.objects
  for delete to authenticated
  using (
    public.is_active_user()
    and bucket_id = 'user-avatars'
    and (storage.foldername(name))[1] = (select auth.uid()::text)
  );

create or replace function public.validate_sale_payment()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_sale public.sales;
  v_expected_bs numeric;
begin
  select * into v_sale
  from public.sales
  where id = new.sale_id;

  if not found then
    raise exception 'SALE_NOT_FOUND';
  end if;

  if new.method = 'EFECTIVO_USD' then
    if new.currency <> 'USD' then
      raise exception 'EFECTIVO_USD_REQUIRES_USD';
    end if;
    if new.exchange_rate_snapshot is null or new.exchange_rate_snapshot <= 0 then
      raise exception 'USD_PAYMENT_REQUIRES_EXCHANGE_RATE';
    end if;
    v_expected_bs := round(new.amount * new.exchange_rate_snapshot, 2);
  elsif new.method in ('EFECTIVO_BS', 'PAGO_MOVIL', 'PUNTO_VENTA', 'TRANSFERENCIA', 'NOTA_CREDITO') then
    if new.currency <> 'BS' then
      raise exception 'BS_PAYMENT_REQUIRES_BS';
    end if;
    v_expected_bs := round(new.amount, 2);
  else
    raise exception 'INVALID_PAYMENT_METHOD';
  end if;

  if abs(new.amount_bs - v_expected_bs) > 0.01 then
    raise exception 'PAYMENT_AMOUNT_MISMATCH:%:%', v_expected_bs, new.amount_bs;
  end if;

  if new.method = 'EFECTIVO_USD'
    and abs(new.exchange_rate_snapshot - v_sale.exchange_rate_bcv) > 0.01 then
    raise exception 'PAYMENT_RATE_MISMATCH';
  end if;
  return new;
end;
$$;

drop trigger if exists validate_sale_payment_before_insert on public.sale_payments;
create trigger validate_sale_payment_before_insert
before insert on public.sale_payments
for each row execute function public.validate_sale_payment();

revoke all on function public.validate_sale_payment() from public, anon;
revoke all on function public.validate_sale_payment() from authenticated;

create or replace function public.close_cashier_shift(
  p_counted_amount_bs numeric,
  p_counted_amount_usd numeric,
  p_exchange_rate_bcv numeric
)
returns public.cashier_shifts
language plpgsql
security definer
set search_path = public
as $$
declare
  v_profile public.profiles;
  v_shift public.cashier_shifts;
  v_expected_bs numeric;
  v_expected_usd numeric;
  v_difference_bs numeric;
  v_authoritative_rate numeric;
begin
  if p_counted_amount_bs is null or p_counted_amount_bs < 0
    or p_counted_amount_usd is null or p_counted_amount_usd < 0 then
    raise exception 'COUNTED_AMOUNT_CANNOT_BE_NEGATIVE';
  end if;

  select value into v_authoritative_rate
  from public.exchange_rates
  where rate_type = 'bcv'
    and source = 'bcv'
    and valid_to is null
  for share;

  if not found or v_authoritative_rate is null or v_authoritative_rate <= 0 then
    raise exception 'OFFICIAL_BCV_RATE_REQUIRED';
  end if;
  if p_exchange_rate_bcv is null
    or abs(p_exchange_rate_bcv - v_authoritative_rate) > 0.01 then
    raise exception 'BCV_RATE_MISMATCH';
  end if;

  select * into v_profile
  from public.profiles
  where id = auth.uid() and active;
  if not found then
    raise exception 'ACTIVE_PROFILE_REQUIRED';
  end if;

  select * into v_shift
  from public.cashier_shifts
  where cashier_id = v_profile.id and status = 'open'
  for update;
  if not found then
    raise exception 'OPEN_SHIFT_REQUIRED';
  end if;

  select
    v_shift.initial_amount_bs + coalesce(sum(case when sp.method = 'EFECTIVO_BS' then sp.amount_bs else 0 end), 0),
    v_shift.initial_amount_usd + coalesce(sum(case when sp.method = 'EFECTIVO_USD' then sp.amount else 0 end), 0)
  into v_expected_bs, v_expected_usd
  from public.sales s
  left join public.sale_payments sp on sp.sale_id = s.id
  where s.shift_id = v_shift.id and s.status = 'completed';

  v_difference_bs := round(
    (p_counted_amount_bs - v_expected_bs)
    + ((p_counted_amount_usd - v_expected_usd) * v_authoritative_rate),
    2
  );

  update public.cashier_shifts
  set status = 'closed',
      closed_at = now(),
      counted_amount_bs = p_counted_amount_bs,
      counted_amount_usd = p_counted_amount_usd,
      expected_amount_bs = v_expected_bs,
      expected_amount_usd = v_expected_usd,
      difference_bs = v_difference_bs,
      exchange_rate_bcv_at_close = v_authoritative_rate,
      closed_by = v_profile.id,
      updated_at = now()
  where id = v_shift.id
  returning * into v_shift;

  return v_shift;
end;
$$;

revoke all on function public.close_cashier_shift(numeric, numeric, numeric)
  from public, anon;
grant execute on function public.close_cashier_shift(numeric, numeric, numeric)
  to authenticated;

create or replace function public.set_my_avatar_path(p_avatar_path text)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then
    raise exception 'AUTHENTICATION_REQUIRED';
  end if;
  if not public.is_active_user() then
    raise exception 'ACTIVE_PROFILE_REQUIRED';
  end if;
  if p_avatar_path is not null
    and p_avatar_path !~ ('^' || auth.uid()::text || '/[A-Za-z0-9._-]+$') then
    raise exception 'INVALID_AVATAR_PATH';
  end if;

  update public.profiles
  set avatar_path = p_avatar_path, updated_at = now()
  where id = auth.uid();
  if not found then
    raise exception 'PROFILE_NOT_FOUND';
  end if;
end;
$$;

revoke all on function public.set_my_avatar_path(text) from public, anon;
grant execute on function public.set_my_avatar_path(text) to authenticated;

create or replace function public.create_credit_customer(
  p_name text,
  p_document text default null,
  p_phone text default null,
  p_credit_limit_bs numeric default 5000
)
returns public.customers
language plpgsql
security definer
set search_path = public
as $$
declare
  v_customer public.customers;
  v_limit numeric;
  v_is_owner boolean;
begin
  if not exists (
    select 1 from public.profiles
    where id = auth.uid() and active
  ) then
    raise exception 'ACTIVE_PROFILE_REQUIRED';
  end if;

  if nullif(trim(p_name), '') is null then
    raise exception 'CUSTOMER_NAME_REQUIRED';
  end if;

  v_is_owner := public.is_owner();
  if v_is_owner then
    v_limit := p_credit_limit_bs;
  else
    select coalesce(credit_limit_default_bs, 5000)
    into v_limit
    from public.app_settings
    where id = 1;
    v_limit := coalesce(v_limit, 5000);
  end if;

  if v_limit is null or v_limit <= 0 then
    raise exception 'INVALID_CREDIT_LIMIT';
  end if;

  insert into public.customers (name, document, phone, credit_limit_bs)
  values (
    trim(p_name),
    nullif(trim(p_document), ''),
    nullif(trim(p_phone), ''),
    v_limit
  )
  returning * into v_customer;
  return v_customer;
exception
  when unique_violation then
    raise exception 'CUSTOMER_DOCUMENT_ALREADY_EXISTS';
end;
$$;

revoke all on function public.create_credit_customer(text, text, text, numeric)
  from public, anon, authenticated;
grant execute on function public.create_credit_customer(text, text, text, numeric)
  to authenticated;
