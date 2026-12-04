-- =========================================================
-- 0008 · Ventas y métricas
-- Requiere 0001, 0004, 0006 y 0007 ya ejecutadas.
--
-- Supuestos a revisar (ver también las notas en el README):
--  · monto_bruto es el monto vendido con IVA incluido (precio de carta).
--  · Ingreso neto = monto / (1 + IVA de ventas de la marca).
--  · Regalía y comisión se calculan sobre monto_bruto, igual que en
--    v_margen_producto. Si la plataforma ya descontó la comisión del
--    monto que se importa, la comisión queda contada dos veces.
--  · Costo = cantidad × costo unitario de la receta a fin de mes
--    (historial de costos de la 0007).
-- =========================================================

-- 1. Ventas importadas --------------------------------------------------

create table public.ventas (
  id uuid primary key default gen_random_uuid(),
  marca_id uuid not null references public.marcas(id),
  canal_id uuid not null references public.canales(id),
  producto_id uuid not null references public.productos(id),
  periodo date not null,                 -- siempre el primer día del mes
  cantidad integer not null check (cantidad > 0),
  monto_bruto numeric(14,2) not null check (monto_bruto >= 0),
  created_at timestamptz not null default now(),
  created_by uuid references public.perfiles(id),
  unique (marca_id, canal_id, producto_id, periodo)
);
create index ventas_periodo_idx on public.ventas (periodo, marca_id, canal_id);

alter table public.ventas enable row level security;

create policy ventas_gestion on public.ventas
  for all to authenticated
  using (public.es_gestion())
  with check (public.es_gestion());

grant select, insert, delete on public.ventas to authenticated;

-- 2. Importación transaccional ----------------------------------------
-- Reemplaza las ventas de una marca, canal y mes. Todo o nada.

create or replace function public.importar_ventas(
  p_marca uuid,
  p_canal uuid,
  p_periodo date,
  p_items jsonb
) returns integer
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_periodo date := date_trunc('month', p_periodo)::date;
  v_filas integer;
begin
  if not public.es_gestion() then
    raise exception 'No autorizado';
  end if;

  delete from public.ventas
  where marca_id = p_marca and canal_id = p_canal and periodo = v_periodo;

  insert into public.ventas (marca_id, canal_id, producto_id, periodo, cantidad, monto_bruto, created_by)
  select
    p_marca,
    p_canal,
    (x->>'producto_id')::uuid,
    v_periodo,
    (x->>'cantidad')::integer,
    (x->>'monto')::numeric,
    auth.uid()
  from jsonb_array_elements(p_items) as x;

  get diagnostics v_filas = row_count;
  return v_filas;
end;
$$;

revoke execute on function public.importar_ventas(uuid, uuid, date, jsonb) from public, anon;
grant execute on function public.importar_ventas(uuid, uuid, date, jsonb) to authenticated;

-- 3. Detalle por venta con margen ---------------------------------------

create view public.v_ventas_detalle with (security_invoker = true) as
select
  v.id,
  v.periodo,
  v.marca_id,
  m.nombre as marca,
  v.canal_id,
  c.codigo as canal,
  v.producto_id,
  p.nombre as producto,
  v.cantidad,
  v.monto_bruto,
  round(v.monto_bruto / (1 + m.iva_ventas_pct / 100), 2) as ingreso_neto,
  round(
    case when m.aplica_regalia
      then v.monto_bruto * m.regalia_pct / 100 * (1 + m.regalia_iva_pct / 100)
      else 0 end
  , 2) as regalia,
  round(coalesce(v.monto_bruto * mc.comision_total_pct / 100, 0), 2) as comision,
  round(k.out_costo * v.cantidad, 2) as costo_insumos,
  k.out_sin_costo as lineas_sin_costo
from public.ventas v
join public.marcas m     on m.id = v.marca_id
join public.canales c    on c.id = v.canal_id
join public.productos p  on p.id = v.producto_id
left join public.marca_canales mc on mc.marca_id = v.marca_id and mc.canal_id = v.canal_id
cross join lateral public.costo_producto_al(
  v.producto_id,
  (date_trunc('month', v.periodo) + interval '1 month' - interval '1 day')::date
) k;

-- 4. Métricas por mes, marca y canal -----------------------------------

create view public.v_metricas_mensual with (security_invoker = true) as
select
  periodo,
  marca_id,
  marca,
  canal_id,
  canal,
  sum(cantidad)                       as unidades,
  sum(monto_bruto)                    as ventas_brutas,
  sum(ingreso_neto)                   as ingreso_neto,
  sum(regalia)                        as regalia,
  sum(comision)                       as comision,
  sum(costo_insumos)                  as costo_insumos,
  sum(ingreso_neto - regalia - comision - costo_insumos) as ganancia,
  round(
    sum(ingreso_neto - regalia - comision - costo_insumos)
    / nullif(sum(ingreso_neto), 0) * 100
  , 1)                                as margen_pct,
  count(*) filter (where lineas_sin_costo > 0) as productos_sin_costo_completo
from public.v_ventas_detalle
group by periodo, marca_id, marca, canal_id, canal;

grant select on public.v_ventas_detalle to authenticated;
grant select on public.v_metricas_mensual to authenticated;
