-- =========================================================
-- 0014 · Ingreso neto = venta bruta (monotributo)
-- Requiere 0001 a 0013 ya ejecutadas.
--
-- Criterio confirmado: las marcas son monotributistas y no discriminan IVA en
-- sus ventas. El precio cobrado es el final, así que el ingreso es la venta bruta.
-- Antes se dividía por 1,21 y eso restaba un IVA que nunca existió.
--
-- Solo cambia la columna ingreso_neto (y lo que depende de ella). Las columnas
-- y sus tipos se mantienen, así que create or replace conserva las dependencias.
-- La columna marcas.iva_ventas_pct queda sin uso; no se borra.
-- =========================================================

-- 1. Margen por producto (usado por Productos y por el costo estimado de recetas).
create or replace view public.v_margen_producto with (security_invoker = true) as
select
  p.id                  as producto_id,
  p.nombre              as producto,
  m.id                  as marca_id,
  m.nombre              as marca,
  c.id                  as canal_id,
  c.codigo              as canal,
  pr.precio             as precio_final,
  c_costo.lineas_receta,
  (c_costo.lineas_receta = 0) as sin_costo,
  round(pr.precio, 2) as ingreso_neto,
  round(case when m.aplica_regalia
             then pr.precio * m.regalia_pct / 100 * (1 + m.regalia_iva_pct / 100)
             else 0 end, 2) as regalia,
  round(coalesce(pr.precio * mc.comision_total_pct / 100, 0), 2) as comision,
  round(c_costo.costo, 2) as costo_insumos,
  round(
    pr.precio
    - case when m.aplica_regalia then pr.precio * m.regalia_pct / 100 * (1 + m.regalia_iva_pct / 100) else 0 end
    - coalesce(pr.precio * mc.comision_total_pct / 100, 0)
    - c_costo.costo
  , 2) as ganancia,
  round(
    (
      pr.precio
      - case when m.aplica_regalia then pr.precio * m.regalia_pct / 100 * (1 + m.regalia_iva_pct / 100) else 0 end
      - coalesce(pr.precio * mc.comision_total_pct / 100, 0)
      - c_costo.costo
    ) / nullif(pr.precio, 0) * 100
  , 1) as margen_pct
from public.precios pr
join public.productos p      on p.id = pr.producto_id
join public.marcas m         on m.id = p.marca_id
join public.canales c        on c.id = pr.canal_id
join public.v_producto_costo c_costo on c_costo.producto_id = p.id
left join public.marca_canales mc on mc.marca_id = m.id and mc.canal_id = c.id;

-- 2. Margen mensual por marca y canal (usado por Métricas y el estado de resultado).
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
    round(b.monto_bruto, 2) as ingreso_neto,
    round(case when m.aplica_regalia
      then b.monto_bruto * m.regalia_pct / 100 * (1 + m.regalia_iva_pct / 100)
      else 0 end, 2) as regalia,
    round(coalesce(b.monto_bruto * mc.comision_total_pct / 100, 0), 2) as comision,
    b.compras as compras_marca_mes,
    case
      when b.compras is not null and b.venta_total > 0
        then round(b.compras * b.monto_bruto / b.venta_total, 2)
      when cr.pct is not null
        then round(b.monto_bruto * cr.pct, 2)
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
