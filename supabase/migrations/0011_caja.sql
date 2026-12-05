-- =========================================================
-- 0011 · Caja proyectada: saldos bancarios
-- Requiere 0001 a 0009 ya ejecutadas.
--
-- Cada fila es el saldo de un banco en una fecha, cargado a mano.
-- La proyección usa el saldo más reciente de cada banco como punto de partida.
-- =========================================================

create table public.saldos_bancarios (
  id uuid primary key default gen_random_uuid(),
  banco text not null,
  fecha date not null,
  monto numeric(14,2) not null,        -- puede ser negativo (descubierto)
  created_at timestamptz not null default now(),
  created_by uuid references public.perfiles(id),
  unique (banco, fecha)
);

alter table public.saldos_bancarios enable row level security;

create policy saldos_bancarios_gestion on public.saldos_bancarios
  for all to authenticated
  using (public.es_gestion())
  with check (public.es_gestion());

grant select, insert, update, delete on public.saldos_bancarios to authenticated;
