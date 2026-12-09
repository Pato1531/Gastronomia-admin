-- Fecha en que se pagó una compra. Caja la usa para descontar del saldo de hoy las compras pagadas
-- después del último saldo cargado. Las compras pagadas antes de esta migración quedan en null (no descuentan).
alter table public.compras add column if not exists pagado_fecha date;
