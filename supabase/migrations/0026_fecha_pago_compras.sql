-- =========================================================
-- 0026 · Fecha de pago programada por compra (tarjeta o débito)
-- Requiere 0001 a 0025 ya ejecutadas.
--
-- compras.fecha_pago_programada: el día en que se debita la compra (tarjeta de crédito,
-- débito automático). Si está cargada, Caja la usa en lugar del plazo del proveedor:
-- la compra sale ese día, y no figura como vencida mientras la fecha no pasó.
-- Si no está cargada, todo sigue igual.
-- =========================================================

alter table public.compras
  add column if not exists fecha_pago_programada date;

-- crear_compra recibe la fecha de pago. Se reemplaza la versión anterior (7 parámetros).
drop function if exists public.crear_compra(uuid, uuid, date, text, text, jsonb, jsonb);

create function public.crear_compra(
  p_marca uuid,
  p_proveedor uuid,
  p_fecha date,
  p_factura text,
  p_notas text,
  p_items jsonb,
  p_ajustes jsonb default '[]'::jsonb,
  p_fecha_pago date default null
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
       + coalesce((select sum((a->>'monto')::numeric) from jsonb_array_elements(coalesce(p_ajustes, '[]'::jsonb)) as a), 0)
    into v_total
    from jsonb_array_elements(p_items) as x;

  insert into public.compras (marca_id, proveedor_id, fecha, numero_factura, total, notas, created_by, fecha_pago_programada)
  values (p_marca, p_proveedor, coalesce(p_fecha, current_date), nullif(p_factura, ''), v_total, nullif(p_notas, ''), auth.uid(), p_fecha_pago)
  returning id into v_id;

  for it in select value from jsonb_array_elements(p_items) loop
    insert into public.compra_items (compra_id, insumo_id, cantidad, precio_unitario, precio_neto, iva_pct, destino)
    values (
      v_id,
      (it->>'insumo_id')::uuid,
      (it->>'cantidad')::numeric,
      (it->>'precio_unitario')::numeric,
      nullif(it->>'precio_neto', '')::numeric,
      nullif(it->>'iva_pct', '')::numeric,
      coalesce(nullif(it->>'destino', ''), 'cmv')
    );
  end loop;

  for it in select value from jsonb_array_elements(coalesce(p_ajustes, '[]'::jsonb)) loop
    insert into public.compra_ajustes (compra_id, concepto, monto)
    values (v_id, it->>'concepto', (it->>'monto')::numeric);
  end loop;

  return v_id;
end;
$$;

revoke all on function public.crear_compra(uuid, uuid, date, text, text, jsonb, jsonb, date) from public;
grant execute on function public.crear_compra(uuid, uuid, date, text, text, jsonb, jsonb, date) to authenticated;
