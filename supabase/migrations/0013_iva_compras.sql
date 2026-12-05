-- =========================================================
-- 0013 · IVA por ítem de compra (monotributo)
-- Requiere 0001 a 0012 ya ejecutadas.
--
-- Criterio: las marcas son monotributistas, así que el IVA de las compras
-- es un costo real. Por eso:
--  · precio_unitario = precio FINAL con IVA. Es lo que usa el costo de insumos,
--    el total de la compra, la caja y el estado de resultado.
--  · precio_neto = lo que se carga en el formulario (sin IVA).
--  · iva_pct = alícuota del ítem (0, 10,5 o 21).
--
-- Los ítems cargados antes de esta migración quedan con precio_neto e iva_pct en null:
-- su precio_unitario se cargó SIN IVA y hay que corregirlos. No se les inventa un IVA.
-- =========================================================

alter table public.compra_items
  add column precio_neto numeric(14,4),
  add column iva_pct numeric(5,2) check (iva_pct in (0, 10.5, 21));

-- Misma firma que la 0006: create or replace conserva permisos y llamadas existentes.
-- Ahora acepta precio_neto e iva_pct por ítem (opcionales).
create or replace function public.crear_compra(
  p_marca uuid,
  p_proveedor uuid,
  p_fecha date,
  p_factura text,
  p_notas text,
  p_items jsonb
) returns uuid
language plpgsql security invoker set search_path = public
as $$
declare
  v_id uuid;
  v_total numeric(14,2);
  it jsonb;
begin
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'La compra necesita al menos un insumo';
  end if;

  select coalesce(sum(round((x->>'cantidad')::numeric * (x->>'precio_unitario')::numeric, 2)), 0)
    into v_total
    from jsonb_array_elements(p_items) as x;

  insert into public.compras (marca_id, proveedor_id, fecha, numero_factura, total, notas, created_by)
  values (p_marca, p_proveedor, coalesce(p_fecha, current_date), nullif(p_factura, ''), v_total, nullif(p_notas, ''), auth.uid())
  returning id into v_id;

  for it in select value from jsonb_array_elements(p_items) loop
    insert into public.compra_items (compra_id, insumo_id, cantidad, precio_unitario, precio_neto, iva_pct)
    values (
      v_id,
      (it->>'insumo_id')::uuid,
      (it->>'cantidad')::numeric,
      (it->>'precio_unitario')::numeric,
      nullif(it->>'precio_neto', '')::numeric,
      nullif(it->>'iva_pct', '')::numeric
    );
  end loop;

  return v_id;
end;
$$;
