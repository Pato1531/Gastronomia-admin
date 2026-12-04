-- =========================================================
-- 0010 · Margen con costo estimado cuando faltan compras
-- Requiere 0008 y 0009 ya ejecutadas.
--
-- Prioridad del costo de cada fila (marca × canal × mes):
--  1. 'compras': compras reales de la marca en el mes, repartidas por canal.
--  2. 'receta':  costo teórico de las recetas (costo / ingreso neto promedio
--                de los productos de esa marca y canal) × ingreso neto.
--                Es una ESTIMACIÓN: se muestra marcada en la app.
--  3. null:     no hay ni compras ni recetas. No se calcula margen.
--
-- Solo se agrega la columna costo_fuente al final, así que
-- create or replace conserva las columnas existentes.
-- =========================================================

create or replace view public.v_margen_canal_mensual with (security_invoker = true) as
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
costo_receta as (
  select vmp.marca_id, vmp.canal_id,
         avg(vmp.costo_insumos / nullif(vmp.ingreso_neto, 0)) as pct
  from public.v_margen_producto vmp
  where vmp.lineas_receta > 0 and vmp.ingreso_neto > 0
  group by vmp.marca_id, vmp.canal_id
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
    case
      when b.compras is not null and b.venta_total > 0
        then round(b.compras * b.monto_bruto / b.venta_total, 2)
      when cr.pct is not null
        then round(b.monto_bruto / (1 + m.iva_ventas_pct / 100) * cr.pct, 2)
      else null
    end as costo_asignado
  from base b
  join public.marcas m on m.id = b.marca_id
  join public.canales c on c.id = b.canal_id
  left join public.marca_canales mc on mc.marca_id = b.marca_id and mc.canal_id = b.canal_id
  left join costo_receta cr on cr.marca_id = b.marca_id and cr.canal_id = b.canal_id
)
select
  x.*,
  case when x.costo_asignado is null then null
       else round(x.ingreso_neto - x.regalia - x.comision - x.costo_asignado, 2) end as ganancia,
  case when x.costo_asignado is null or x.ingreso_neto = 0 then null
       else round((x.ingreso_neto - x.regalia - x.comision - x.costo_asignado) / x.ingreso_neto * 100, 1) end as margen_pct,
  case when x.costo_asignado is null then null
       when x.compras_marca_mes is not null then 'compras'
       else 'receta' end as costo_fuente
from calculo x;

grant select on public.v_margen_canal_mensual to authenticated;
