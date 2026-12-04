-- =========================================================
-- 0007 · Historial de costos (opción B)
-- Requiere 0001, 0004, 0005 y 0006 ya ejecutadas.
--
-- Criterio:
--  · El costo de un insumo en una fecha es el precio unitario de la
--    última compra con fecha <= esa fecha.
--  · Si no hay compras hasta esa fecha, se usa el costo manual vigente
--    en esa fecha (insumo_costos_manual). Es el respaldo.
--  · Cada cambio de insumos.costo_unitario queda registrado por trigger.
-- =========================================================

-- 1. Historial de costos manuales ------------------------------------

create table public.insumo_costos_manual (
  id uuid primary key default gen_random_uuid(),
  insumo_id uuid not null references public.insumos(id) on delete cascade,
  costo_unitario numeric(14,4) not null check (costo_unitario >= 0),
  vigente_desde date not null default current_date,
  created_at timestamptz not null default now()
);
create index insumo_costos_manual_idx on public.insumo_costos_manual (insumo_id, vigente_desde desc, created_at desc);

-- Carga inicial con el costo actual de cada insumo. Fecha antigua para
-- que cualquier compra cargada después lo supere.
insert into public.insumo_costos_manual (insumo_id, costo_unitario, vigente_desde)
select id, costo_unitario, date '2000-01-01' from public.insumos;

alter table public.insumo_costos_manual enable row level security;

-- Los costos son solo para gestión (dueño y administrativa).
create policy costos_manual_ver on public.insumo_costos_manual
  for select to authenticated using (public.es_gestion());

grant select on public.insumo_costos_manual to authenticated;

-- Registra cada alta y cambio de costo manual.
create or replace function public.registrar_costo_manual()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op = 'INSERT' then
    insert into public.insumo_costos_manual (insumo_id, costo_unitario, vigente_desde)
    values (new.id, new.costo_unitario, current_date);
  elsif new.costo_unitario is distinct from old.costo_unitario then
    insert into public.insumo_costos_manual (insumo_id, costo_unitario, vigente_desde)
    values (new.id, new.costo_unitario, current_date);
  end if;
  return new;
end;
$$;

create trigger insumos_registrar_costo_insert
  after insert on public.insumos
  for each row execute function public.registrar_costo_manual();

create trigger insumos_registrar_costo_update
  after update of costo_unitario on public.insumos
  for each row execute function public.registrar_costo_manual();

-- 2. Costo de un insumo en una fecha ---------------------------------

-- Nombres de salida con prefijo para no chocar con columnas de las tablas.
create or replace function public.costo_insumo_al(p_insumo uuid, p_fecha date)
returns numeric
language sql
stable
security invoker
set search_path = public
as $$
  select coalesce(
    (
      select ci.precio_unitario
      from public.compra_items ci
      join public.compras c on c.id = ci.compra_id
      where ci.insumo_id = p_insumo and c.fecha <= p_fecha
      order by c.fecha desc, c.created_at desc
      limit 1
    ),
    (
      select m.costo_unitario
      from public.insumo_costos_manual m
      where m.insumo_id = p_insumo and m.vigente_desde <= p_fecha
      order by m.vigente_desde desc, m.created_at desc
      limit 1
    )
  );
$$;

-- Vista con el costo vigente hoy de cada insumo.
create view public.v_insumo_costo_vigente with (security_invoker = true) as
select
  i.id as insumo_id,
  i.nombre,
  i.grupo,
  public.costo_insumo_al(i.id, current_date) as costo_unitario,
  (
    select max(c.fecha)
    from public.compra_items ci
    join public.compras c on c.id = ci.compra_id
    where ci.insumo_id = i.id
  ) as ultima_compra
from public.insumos i;

grant select on public.v_insumo_costo_vigente to authenticated;

-- 3. Costo de un producto en una fecha -------------------------------

create or replace function public.costo_producto_al(p_producto uuid, p_fecha date)
returns table (out_costo numeric, out_lineas bigint, out_sin_costo bigint)
language sql
stable
security invoker
set search_path = public
as $$
  select
    coalesce(sum(r.cantidad * (1 + r.merma_pct / 100) * coalesce(k.costo, 0)), 0),
    count(r.id),
    count(r.id) filter (where k.costo is null or k.costo = 0)
  from public.receta_items r
  cross join lateral (select public.costo_insumo_al(r.insumo_id, p_fecha) as costo) k
  where r.producto_id = p_producto;
$$;

-- 4. v_producto_costo: misma forma, con una columna nueva al final ----
-- create or replace conserva v_margen_producto, que depende de esta vista.

create or replace view public.v_producto_costo with (security_invoker = true) as
select
  p.id as producto_id,
  p.marca_id,
  p.nombre,
  k.out_lineas as lineas_receta,
  k.out_costo as costo,
  k.out_sin_costo as lineas_sin_costo
from public.productos p
cross join lateral public.costo_producto_al(p.id, current_date) k;
