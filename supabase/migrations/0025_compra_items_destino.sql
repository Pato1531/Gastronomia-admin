-- =========================================================
-- 0025 · Destino de cada línea de compra: CMV o gasto operativo
-- Requiere 0001 a 0024 ya ejecutadas.
--
-- destino = 'cmv'       → costo de mercadería (default, como hasta ahora).
-- destino = 'operativo' → insumo que no va a ningún producto (lavandina, detergente, vinagre).
--   · la compra igual se paga completa (caja no cambia).
--   · Resultado la saca del CMV y la muestra como gasto operativo.
-- Los ajustes (envío, descuento, etc.) siguen siendo CMV.
-- =========================================================

alter table public.compra_items
  add column if not exists destino text not null default 'cmv'
  check (destino in ('cmv', 'operativo'));

-- Las dos funciones de compra guardan el destino de cada línea. Si no viene, queda 'cmv'.
create or replace function public.crear_compra(
  p_marca uuid,
  p_proveedor uuid,
  p_fecha date,
  p_factura text,
  p_notas text,
  p_items jsonb,
  p_ajustes jsonb default '[]'::jsonb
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

  insert into public.compras (marca_id, proveedor_id, fecha, numero_factura, total, notas, created_by)
  values (p_marca, p_proveedor, coalesce(p_fecha, current_date), nullif(p_factura, ''), v_total, nullif(p_notas, ''), auth.uid())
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

create or replace function public.actualizar_compra_items(
  p_compra uuid,
  p_items jsonb,
  p_ajustes jsonb
) returns void
language plpgsql security invoker set search_path = public
as $$
declare
  v_total numeric(14,2);
  it jsonb;
begin
  if not public.es_gestion() then
    raise exception 'Solo gestión puede editar compras';
  end if;
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'La compra necesita al menos un insumo';
  end if;

  delete from public.compra_items where compra_id = p_compra;
  delete from public.compra_ajustes where compra_id = p_compra;

  for it in select value from jsonb_array_elements(p_items) loop
    insert into public.compra_items (compra_id, insumo_id, cantidad, precio_unitario, precio_neto, iva_pct, destino)
    values (
      p_compra,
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
    values (p_compra, it->>'concepto', (it->>'monto')::numeric);
  end loop;

  select coalesce((select sum(subtotal) from public.compra_items where compra_id = p_compra), 0)
       + coalesce((select sum(monto) from public.compra_ajustes where compra_id = p_compra), 0)
    into v_total;

  update public.compras set total = v_total where id = p_compra;
end;
$$;
