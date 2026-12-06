-- =========================================================
-- 0018 · Cheques: marca de "armado"
-- Ejecutar DESPUÉS de 0016.
--
-- Un cheque puede estar cargado y aprobado (emitido) pero todavía no armado en papel.
-- "armado" lo marca cualquiera de la gestión. No cambia el estado ni saca el cheque de caja.
-- =========================================================

alter table public.cheques add column if not exists armado boolean not null default false;
