-- =========================================================
-- 0006 · Compras: cierre de permisos y carga atómica
-- Ejecutar DESPUÉS de 0005_cheques_seguridad.sql.
--
-- Problema que corrige: compras_editar y compra_items_editar (0001)
-- dejaban a CUALQUIER usuario, incluido el empleado, cambiar precios,
-- totales y el estado de pago de una compra.
-- =========================================================

-- 1) Solo gestión modifica compras. Cualquier usuario con perfil puede cargarlas.
drop policy if exists compras_editar on public.compras;
create policy compras_editar on public.compras for update to authenticated
  using (public.es_gestion()) with check (public.es_gestion());

drop policy if exists compra_items_editar on public.compra_items;
create policy compra_items_editar on public.compra_items for update to authenticated
  using (public.es_gestion()) with check (public.es_gestion());

-- 2) Alta de compra en una sola transacción: cabecera + items + total.
--    security invoker: aplica las políticas RLS del usuario que la llama.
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
    insert into public.compra_items (compra_id, insumo_id, cantidad, precio_unitario)
    values (v_id, (it->>'insumo_id')::uuid, (it->>'cantidad')::numeric, (it->>'precio_unitario')::numeric);
  end loop;

  return v_id;
end;
$$;

revoke all on function public.crear_compra(uuid, uuid, date, text, text, jsonb) from public;
grant execute on function public.crear_compra(uuid, uuid, date, text, text, jsonb) to authenticated;
