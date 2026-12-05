-- =========================================================
-- 0012 · Forma y plazo de pago por proveedor
-- Requiere 0001 a 0011 ya ejecutadas.
--
-- condicion_pago (texto libre) se mantiene como referencia visual.
-- forma_pago y plazo_dias son los campos que usa la caja para saber
-- cuándo sale la plata de cada compra.
--  · cuenta_corriente: se paga plazo_dias después de la fecha de la compra.
--  · contado: se paga el mismo día (plazo 0).
--  · transferencia: igual que contado, pero por transferencia.
--  · echeq: se paga con cheques; la caja NO la cuenta para no duplicar cheques.
-- =========================================================

alter table public.proveedores
  add column forma_pago text check (forma_pago in ('cuenta_corriente', 'contado', 'transferencia', 'echeq')),
  add column plazo_dias integer check (plazo_dias between 0 and 365);

-- Carga inicial desde el texto que ya estaba cargado. El orden importa: ECHEQ primero.
update public.proveedores set forma_pago = 'echeq'
  where forma_pago is null and condicion_pago ilike '%echeq%';

update public.proveedores
  set forma_pago = 'cuenta_corriente',
      plazo_dias = nullif(substring(condicion_pago from '\d+'), '')::integer
  where forma_pago is null and condicion_pago ilike '%cta%cte%';

update public.proveedores set forma_pago = 'transferencia'
  where forma_pago is null and condicion_pago ilike '%transfer%';

update public.proveedores set forma_pago = 'contado', plazo_dias = 0
  where forma_pago is null and condicion_pago ilike 'contado%';

-- Revisar en Proveedores: los que quedaron sin forma_pago o con cuenta corriente sin plazo
-- no entran en la caja hasta que se completen.
