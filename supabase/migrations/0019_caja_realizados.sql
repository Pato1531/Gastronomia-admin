-- Caja: movimientos ya realizados (gastos pagados y cobros recibidos).
alter table public.gastos add column if not exists pagado_fecha date;

create table if not exists public.cobros_recibidos (
  semana_inicio date primary key,
  fecha date not null,
  monto numeric(14,2) not null check (monto >= 0)
);

alter table public.cobros_recibidos enable row level security;

drop policy if exists "cobros_recibidos_gestion" on public.cobros_recibidos;
create policy "cobros_recibidos_gestion" on public.cobros_recibidos
  for all to authenticated
  using (public.es_gestion())
  with check (public.es_gestion());

grant select, insert, update, delete on public.cobros_recibidos to authenticated;
grant all on public.cobros_recibidos to service_role;
