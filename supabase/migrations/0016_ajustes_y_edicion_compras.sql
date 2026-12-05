-- =========================================================
-- 0016 · Ajustes de compra y edición de ítems
-- Requiere 0001 a 0015 ya ejecutadas.
--
-- Ajuste: una línea que no es un insumo (envío, descuento, redondeo, recargo).
--  · monto con IVA, puede ser negativo (descuento).
--  · suma al total de la compra, que es lo que sale de caja.
--  · NO cambia el costo de los insumos. Un descuento que corresponda a un insumo
--    puede cargarse como ajuste, pero no baja el costo unitario de ese insumo.
--
-- Editar compra: reemplaza todos los ítems y ajustes y recalcula el total.
-- Solo gestión puede editar. Los costos de insumos se recalculan solos, porque usan compra_items.
-- =========================================================

create table public.compra_ajustes (
  id uuid primary key default gen_random_uuid(),
  compra_id uuid not null references public.compras(id) on delete cascade,
  concepto text not null check (length(concepto) between 1 and 120),
  monto numeric(14,2) not null,          -- con IVA; puede ser negativo
  created_at timestamptz not null default now()
);

alter table public.compra_ajustes enable row level security;

-- Los montos son de gestión. El empleado puede agregar ajustes a sus propias compras, como en crear_compra.
create policy compra_ajustes_ver on public.compra_ajustes
  for select to authenticated using (public.es_gestion());

create policy compra_ajustes_cargar on public.compra_ajustes
  for insert to authenticated
  with check (
    public.es_gestion()
    or exists (select 1 from public.compras c where c.id = compra_id and c.created_by = auth.uid())
  );

create policy compra_ajustes_editar on public.compra_ajustes
  for update to authenticated using (public.es_gestion()) with check (public.es_gestion());

create policy compra_ajustes_borrar on public.compra_ajustes
  for delete to authenticated using (public.es_gestion());

grant select, insert, update, delete on public.compra_ajustes to authenticated;

-- 1. crear_compra acepta ajustes (parámetro opcional al final).
drop function if exists public.crear_compra(uuid, uuid, date, text, text, jsonb);

create function public.crear_compra(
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

  for it in select value from jsonb_array_elements(coalesce(p_ajustes, '[]'::jsonb)) loop
    insert into public.compra_ajustes (compra_id, concepto, monto)
    values (v_id, it->>'concepto', (it->>'monto')::numeric);
  end loop;

  return v_id;
end;
$$;

revoke all on function public.crear_compra(uuid, uuid, date, text, text, jsonb, jsonb) from public;
grant execute on function public.crear_compra(uuid, uuid, date, text, text, jsonb, jsonb) to authenticated;

-- 2. Editar los ítems y ajustes de una compra guardada (solo gestión).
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
    insert into public.compra_items (compra_id, insumo_id, cantidad, precio_unitario, precio_neto, iva_pct)
    values (
      p_compra,
      (it->>'insumo_id')::uuid,
      (it->>'cantidad')::numeric,
      (it->>'precio_unitario')::numeric,
      nullif(it->>'precio_neto', '')::numeric,
      nullif(it->>'iva_pct', '')::numeric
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

revoke all on function public.actualizar_compra_items(uuid, jsonb, jsonb) from public;
grant execute on function public.actualizar_compra_items(uuid, jsonb, jsonb) to authenticated;
