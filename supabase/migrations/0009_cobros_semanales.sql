-- =========================================================
-- 0009 · Cobros y ventas semanales por plataforma
-- Requiere 0001 a 0008 ya ejecutadas.
--
-- Modelo:
--  · Cada fila es una semana (lunes a domingo), una plataforma (canal),
--    un segmento (panino = marcas del grupo Panino; resto = el resto)
--    y un tipo ('cobro' o 'venta'). Son series separadas: no se mezclan.
--  · Para el mes, una semana cuenta en el mes donde cae su jueves.
--  · Las estimaciones del mes se hacen en la app (lib/semanas.ts).
-- =========================================================

-- 1. Grupos de empresa ----------------------------------------------------
-- Panino, Nino y Goat forman la empresa Panino. La Rebozada va aparte.

update public.marcas set grupo = 'Panino' where nombre in ('Panino', 'Nino', 'Goat');
update public.marcas set grupo = 'La Rebozada' where nombre = 'La Rebozada';

-- 2. Datos semanales -------------------------------------------------------

create table public.semanas_plataforma (
  id uuid primary key default gen_random_uuid(),
  tipo text not null check (tipo in ('cobro', 'venta')),
  semana_inicio date not null,          -- siempre un lunes (se valida en la app)
  canal_id uuid not null references public.canales(id),
  segmento text not null check (segmento in ('panino', 'resto')),
  monto numeric(14,2) not null check (monto >= 0),
  created_at timestamptz not null default now(),
  created_by uuid references public.perfiles(id),
  unique (tipo, semana_inicio, canal_id, segmento)
);

alter table public.semanas_plataforma enable row level security;

create policy semanas_plataforma_gestion on public.semanas_plataforma
  for all to authenticated
  using (public.es_gestion())
  with check (public.es_gestion());

grant select, insert, update, delete on public.semanas_plataforma to authenticated;
