-- =========================================================
-- 0008 · Ventas mensuales y margen por empresa
-- Requiere 0001, 0004, 0006 y 0007 ya ejecutadas.
-- Reemplaza la versión anterior de esta migración (nunca se ejecutó).
--
-- Modelo:
--  · Las ventas se cargan como total facturado por mes, marca y canal.
--    No hay detalle por producto: el margen por producto sigue en Productos.
--  · Ingreso neto = venta / (1 + IVA de ventas de la marca).
--  · Regalía y comisión se calculan sobre la venta bruta (configuración
--    de marcas y marca_canales).
--  · Costo = compras de insumos de la marca en el mes, repartido entre
--    sus canales en proporción a la venta. Si la marca no tiene compras
--    cargadas en el mes, el costo queda null y no se muestra margen.
--  · Supuesto a validar: los totales de compras se toman tal como están
--    cargados (con o sin IVA según cómo cargues los precios).
-- =========================================================

-- 0. Limpieza de la versión anterior, por si alguna vez se corrió.
drop view if exists public.v_metricas_mensual;
drop view if exists public.v_ventas_detalle;
drop table if exists public.ventas;

-- 1. Ventas mensuales -----------------------------------------------------

create table public.ventas_mensuales (
  id uuid primary key default gen_random_uuid(),
  marca_id uuid not null references public.marcas(id),
  canal_id uuid not null references public.canales(id),
  periodo date not null,                 -- siempre el primer día del mes
  monto_bruto numeric(14,2) not null check (monto_bruto >= 0),
  created_at timestamptz not null default now(),
  created_by uuid references public.perfiles(id),
  unique (marca_id, canal_id, periodo)
);

alter table public.ventas_mensuales enable row level security;

create policy ventas_mensuales_gestion on public.ventas_mensuales
  for all to authenticated
  using (public.es_gestion())
  with check (public.es_gestion());

grant select, insert, update, delete on public.ventas_mensuales to authenticated;

-- 2. Importación: alta o reemplazo por marca, canal y mes -----------------

create or replace function public.importar_ventas_mensuales(p_items jsonb)
returns integer
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_filas integer;
begin
  if not public.es_gestion() then
    raise exception 'No autorizado';
  end if;

  insert into public.ventas_mensuales (marca_id, canal_id, periodo, monto_bruto, created_by)
  select
    (x->>'marca_id')::uuid,
    (x->>'canal_id')::uuid,
    date_trunc('month', (x->>'periodo')::date)::date,
    (x->>'monto')::numeric,
    auth.uid()
  from jsonb_array_elements(p_items) as x
  on conflict (marca_id, canal_id, periodo)
  do update set monto_bruto = excluded.monto_bruto,
                created_by = excluded.created_by,
                created_at = now();

  get diagnostics v_filas = row_count;
  return v_filas;
end;
$$;

revoke execute on function public.importar_ventas_mensuales(jsonb) from public, anon;
grant execute on function public.importar_ventas_mensuales(jsonb) to authenticated;

-- 3. Margen por marca, canal y mes ----------------------------------------

create view public.v_margen_canal_mensual with (security_invoker = true) as
with ventas_marca_mes as (
  select marca_id, periodo, sum(monto_bruto) as venta_total
  from public.ventas_mensuales
  group by marca_id, periodo
),
compras_marca_mes as (
  select marca_id, date_trunc('month', fecha)::date as periodo, sum(total) as compras
  from public.compras
  group by marca_id, date_trunc('month', fecha)::date
),
base as (
  select
    v.marca_id, v.canal_id, v.periodo, v.monto_bruto,
    vm.venta_total, cm.compras
  from public.ventas_mensuales v
  join ventas_marca_mes vm on vm.marca_id = v.marca_id and vm.periodo = v.periodo
  left join compras_marca_mes cm on cm.marca_id = v.marca_id and cm.periodo = v.periodo
),
calculo as (
  select
    b.periodo,
    m.id as marca_id,
    m.nombre as marca,
    coalesce(m.grupo, 'Sin empresa') as empresa,
    c.id as canal_id,
    c.codigo as canal,
    b.monto_bruto as ventas_brutas,
    round(b.monto_bruto / (1 + m.iva_ventas_pct / 100), 2) as ingreso_neto,
    round(case when m.aplica_regalia
      then b.monto_bruto * m.regalia_pct / 100 * (1 + m.regalia_iva_pct / 100)
      else 0 end, 2) as regalia,
    round(coalesce(b.monto_bruto * mc.comision_total_pct / 100, 0), 2) as comision,
    b.compras as compras_marca_mes,
    case when b.compras is null or b.venta_total = 0 then null
         else round(b.compras * b.monto_bruto / b.venta_total, 2) end as costo_asignado
  from base b
  join public.marcas m on m.id = b.marca_id
  join public.canales c on c.id = b.canal_id
  left join public.marca_canales mc on mc.marca_id = b.marca_id and mc.canal_id = b.canal_id
)
select
  x.*,
  case when x.costo_asignado is null then null
       else round(x.ingreso_neto - x.regalia - x.comision - x.costo_asignado, 2) end as ganancia,
  case when x.costo_asignado is null or x.ingreso_neto = 0 then null
       else round((x.ingreso_neto - x.regalia - x.comision - x.costo_asignado) / x.ingreso_neto * 100, 1) end as margen_pct
from calculo x;

grant select on public.ventas_mensuales to authenticated;
grant select on public.v_margen_canal_mensual to authenticated;
