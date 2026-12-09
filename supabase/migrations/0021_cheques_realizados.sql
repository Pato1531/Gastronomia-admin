-- Cheques ya pagados (o cobrados) por transferencia antes de su fecha de pago.
-- No cambian el estado del cheque. Si la fecha es posterior al último saldo cargado, ajustan el saldo de hoy.
alter table public.cheques add column if not exists realizado_fecha date;
