-- =========================================================
-- 0005 · Cheques: protección después de la aprobación
-- Ejecutar DESPUÉS de 0001_schema.sql.
--
-- Problema que corrige: la política de 0001 dejaba a administrativa
-- editar el monto o la fecha de un cheque ya aprobado, y borrarlo.
-- =========================================================

-- 1) Un cheque aprobado solo lo modifica el dueño, y nadie lo vuelve a pendiente.
create or replace function public.proteger_cheque()
returns trigger
language plpgsql security definer set search_path = public
as $$
begin
  if public.mi_rol() is distinct from 'dueno' then
    if old.estado <> 'pendiente_aprobacion' and (
         new.monto is distinct from old.monto
      or new.fecha_emision is distinct from old.fecha_emision
      or new.fecha_pago is distinct from old.fecha_pago
      or new.banco is distinct from old.banco
      or new.numero is distinct from old.numero
      or new.marca_id is distinct from old.marca_id
      or new.proveedor_id is distinct from old.proveedor_id
      or new.cuit_beneficiario is distinct from old.cuit_beneficiario
      or new.tipo is distinct from old.tipo
      or new.formato is distinct from old.formato
    ) then
      raise exception 'Un cheque aprobado solo puede modificarlo el dueño';
    end if;

    if new.estado = 'pendiente_aprobacion' and old.estado <> 'pendiente_aprobacion' then
      raise exception 'No se puede volver a pendiente un cheque ya aprobado';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists cheques_proteger on public.cheques;
create trigger cheques_proteger
before update on public.cheques
for each row execute function public.proteger_cheque();

-- 2) Políticas: la gestión lee, carga y edita; solo el dueño borra, y solo pendientes.
drop policy if exists cheques_gestion on public.cheques;

create policy cheques_ver on public.cheques for select to authenticated
  using (public.es_gestion());
create policy cheques_cargar on public.cheques for insert to authenticated
  with check (public.es_gestion());
create policy cheques_editar on public.cheques for update to authenticated
  using (public.es_gestion()) with check (public.es_gestion());
create policy cheques_borrar on public.cheques for delete to authenticated
  using (public.mi_rol() = 'dueno' and estado = 'pendiente_aprobacion');
