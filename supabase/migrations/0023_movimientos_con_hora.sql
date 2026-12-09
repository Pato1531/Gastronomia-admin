-- Hora exacta de cada movimiento realizado. Caja compara la hora del pago con la hora en que se cargó el último saldo
-- bancario (saldos_bancarios.created_at), así un pago del mismo día cuenta si fue después de cargar el saldo.
-- Los marcados anteriores reciben la medianoche (hora de Buenos Aires) de su fecha.
alter table public.gastos add column if not exists pagado_at timestamptz;
update public.gastos set pagado_at = (pagado_fecha::timestamp at time zone 'America/Argentina/Buenos_Aires')
  where pagado_fecha is not null and pagado_at is null;

alter table public.compras add column if not exists pagado_at timestamptz;
update public.compras set pagado_at = (pagado_fecha::timestamp at time zone 'America/Argentina/Buenos_Aires')
  where pagado_fecha is not null and pagado_at is null;

alter table public.cheques add column if not exists realizado_at timestamptz;
update public.cheques set realizado_at = (realizado_fecha::timestamp at time zone 'America/Argentina/Buenos_Aires')
  where realizado_fecha is not null and realizado_at is null;

alter table public.cobros_recibidos add column if not exists recibido_at timestamptz;
update public.cobros_recibidos set recibido_at = (fecha::timestamp at time zone 'America/Argentina/Buenos_Aires')
  where recibido_at is null;
