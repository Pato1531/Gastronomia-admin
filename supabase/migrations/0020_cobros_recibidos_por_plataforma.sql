-- Cobros recibidos por plataforma (PedidosYa y Rappi pagan en días distintos).
-- Reemplaza la tabla de 0019, que marcaba la semana completa. Los marcados previos se pierden:
-- eran la versión por semana y hay que volver a marcarlos.
drop table if exists public.cobros_recibidos;

create table public.cobros_recibidos (
  semana_inicio date not null,
  plataforma text not null check (plataforma in ('pedidosya', 'rappi')),
  fecha date not null,
  monto numeric(14,2) not null check (monto >= 0),
  primary key (semana_inicio, plataforma)
);

alter table public.cobros_recibidos enable row level security;

drop policy if exists "cobros_recibidos_gestion" on public.cobros_recibidos;
create policy "cobros_recibidos_gestion" on public.cobros_recibidos
  for all to authenticated
  using (public.es_gestion())
  with check (public.es_gestion());

grant select, insert, update, delete on public.cobros_recibidos to authenticated;
grant all on public.cobros_recibidos to service_role;
