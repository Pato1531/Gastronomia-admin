-- =========================================================
-- Gastronomía · Administración — Esquema inicial (v1)
-- Ejecutar completo en Supabase → SQL Editor → New query.
-- Es seguro ejecutarlo una sola vez sobre un proyecto vacío.
-- =========================================================

-- ---------- Tipos ----------
create type public.rol_usuario as enum ('dueno', 'administrativa', 'empleado');
create type public.estado_cheque as enum ('pendiente_aprobacion', 'emitido', 'entregado', 'cobrado', 'rechazado', 'anulado');
create type public.tipo_cheque as enum ('pago', 'cobro');
create type public.formato_cheque as enum ('echeq', 'papel');

-- ---------- Usuarios y roles ----------
create table public.perfiles (
  id uuid primary key references auth.users(id) on delete cascade,
  nombre text not null,
  rol public.rol_usuario not null,
  activo boolean not null default true,
  created_at timestamptz not null default now()
);

create or replace function public.mi_rol()
returns public.rol_usuario
language sql stable security definer set search_path = public
as $$
  select p.rol from public.perfiles p where p.id = auth.uid() and p.activo
$$;

create or replace function public.es_gestion()
returns boolean
language sql stable security definer set search_path = public
as $$
  select public.mi_rol() in ('dueno', 'administrativa')
$$;

-- ---------- Marcas y canales ----------
create table public.marcas (
  id uuid primary key default gen_random_uuid(),
  nombre text not null unique,
  grupo text,
  aplica_regalia boolean not null default true,
  regalia_pct numeric(5,2) not null default 4,
  regalia_iva_pct numeric(5,2) not null default 21,
  activa boolean not null default true,
  created_at timestamptz not null default now()
);

create table public.canales (
  id uuid primary key default gen_random_uuid(),
  codigo text not null unique,
  nombre text not null,
  comision_pct numeric(5,2) not null default 0,
  comision_iva_pct numeric(5,2) not null default 21,
  activo boolean not null default true
);

-- ---------- Proveedores ----------
create table public.proveedores (
  id uuid primary key default gen_random_uuid(),
  nombre text not null,
  cuit text,
  contacto text,
  condicion_pago text,
  notas text,
  activo boolean not null default true,
  created_at timestamptz not null default now()
);

-- ---------- Insumos (catálogo común a todas las marcas) ----------
create table public.insumos (
  id uuid primary key default gen_random_uuid(),
  nombre text not null unique,
  unidad text not null check (unidad in ('kg', 'unidad', 'litro')),
  costo_unitario numeric(14,4) not null default 0 check (costo_unitario >= 0),
  proveedor_id uuid references public.proveedores(id) on delete set null,
  activo boolean not null default true,
  updated_at timestamptz not null default now()
);

-- ---------- Productos, recetas y precios ----------
create table public.productos (
  id uuid primary key default gen_random_uuid(),
  marca_id uuid not null references public.marcas(id),
  nombre text not null,
  categoria text,
  activo boolean not null default true,
  created_at timestamptz not null default now(),
  unique (marca_id, nombre)
);

-- Una sola línea por insumo y producto: evita recetas duplicadas.
create table public.receta_items (
  id uuid primary key default gen_random_uuid(),
  producto_id uuid not null references public.productos(id) on delete cascade,
  insumo_id uuid not null references public.insumos(id),
  cantidad numeric(12,4) not null check (cantidad > 0),
  merma_pct numeric(5,2) not null default 0 check (merma_pct >= 0),
  unique (producto_id, insumo_id)
);

create table public.precios (
  id uuid primary key default gen_random_uuid(),
  producto_id uuid not null references public.productos(id) on delete cascade,
  canal_id uuid not null references public.canales(id),
  precio numeric(14,2) not null check (precio >= 0),
  updated_at timestamptz not null default now(),
  unique (producto_id, canal_id)
);

-- Costo de cada producto, calculado desde su receta.
-- lineas_receta = 0 significa "sin costo": la UI no debe mostrar margen.
create view public.v_producto_costo with (security_invoker = true) as
select
  p.id as producto_id,
  p.marca_id,
  p.nombre,
  count(r.id) as lineas_receta,
  coalesce(sum(r.cantidad * (1 + r.merma_pct / 100) * i.costo_unitario), 0) as costo
from public.productos p
left join public.receta_items r on r.producto_id = p.id
left join public.insumos i on i.id = r.insumo_id
group by p.id, p.marca_id, p.nombre;

-- ---------- Compras ----------
create table public.compras (
  id uuid primary key default gen_random_uuid(),
  marca_id uuid not null references public.marcas(id),
  proveedor_id uuid not null references public.proveedores(id),
  fecha date not null default current_date,
  numero_factura text,
  total numeric(14,2) not null default 0 check (total >= 0),
  estado text not null default 'pendiente' check (estado in ('pendiente', 'parcial', 'pagada')),
  archivo_url text,
  notas text,
  created_by uuid references public.perfiles(id),
  created_at timestamptz not null default now()
);
create index compras_fecha_idx on public.compras (fecha);

create table public.compra_items (
  id uuid primary key default gen_random_uuid(),
  compra_id uuid not null references public.compras(id) on delete cascade,
  insumo_id uuid not null references public.insumos(id),
  cantidad numeric(12,3) not null check (cantidad > 0),
  precio_unitario numeric(14,4) not null check (precio_unitario >= 0),
  subtotal numeric(14,2) generated always as (round(cantidad * precio_unitario, 2)) stored
);

-- ---------- Cheques ----------
create table public.cheques (
  id uuid primary key default gen_random_uuid(),
  marca_id uuid not null references public.marcas(id),
  proveedor_id uuid references public.proveedores(id),
  tipo public.tipo_cheque not null default 'pago',
  formato public.formato_cheque not null default 'echeq',
  banco text not null,
  numero text,
  cuit_beneficiario text,
  monto numeric(14,2) not null check (monto > 0),
  fecha_emision date not null default current_date,
  fecha_pago date not null,
  estado public.estado_cheque not null default 'pendiente_aprobacion',
  concepto text,
  notas text,
  creado_por uuid references public.perfiles(id),
  aprobado_por uuid references public.perfiles(id),
  aprobado_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (fecha_pago >= fecha_emision)
);
create index cheques_fecha_pago_idx on public.cheques (fecha_pago);

-- Reglas de aprobación: solo el dueño aprueba (pasa a 'emitido').
create or replace function public.validar_cheque()
returns trigger
language plpgsql security definer set search_path = public
as $$
begin
  if tg_op = 'INSERT' then
    if new.estado <> 'pendiente_aprobacion' and public.mi_rol() is distinct from 'dueno' then
      raise exception 'Solo el dueño puede cargar un cheque ya aprobado';
    end if;
    new.creado_por := coalesce(new.creado_por, auth.uid());
    return new;
  end if;

  if old.estado = 'pendiente_aprobacion' and new.estado = 'emitido' then
    if public.mi_rol() is distinct from 'dueno' then
      raise exception 'Solo el dueño aprueba pagos';
    end if;
    new.aprobado_por := auth.uid();
    new.aprobado_at := now();
  end if;

  new.updated_at := now();
  return new;
end;
$$;

create trigger cheques_validar
before insert or update on public.cheques
for each row execute function public.validar_cheque();

-- ---------- Gastos (compartidos o por marca) ----------
create table public.gastos (
  id uuid primary key default gen_random_uuid(),
  fecha date not null default current_date,
  concepto text not null,
  categoria text,
  monto numeric(14,2) not null check (monto >= 0),
  marca_id uuid references public.marcas(id),  -- null = compartido
  notas text,
  created_by uuid references public.perfiles(id),
  created_at timestamptz not null default now()
);
create index gastos_fecha_idx on public.gastos (fecha);

-- =========================================================
-- Seguridad (RLS)
-- Dueño: todo. Administrativa: gestión administrativa.
-- Empleado: compras e insumos, sin cheques ni costos de marca.
-- =========================================================
alter table public.perfiles enable row level security;
alter table public.marcas enable row level security;
alter table public.canales enable row level security;
alter table public.proveedores enable row level security;
alter table public.insumos enable row level security;
alter table public.productos enable row level security;
alter table public.receta_items enable row level security;
alter table public.precios enable row level security;
alter table public.compras enable row level security;
alter table public.compra_items enable row level security;
alter table public.cheques enable row level security;
alter table public.gastos enable row level security;

-- perfiles: cada uno ve el suyo; el dueño gestiona todos
create policy perfiles_ver on public.perfiles for select to authenticated
  using (id = auth.uid() or public.mi_rol() = 'dueno');
create policy perfiles_dueno on public.perfiles for all to authenticated
  using (public.mi_rol() = 'dueno') with check (public.mi_rol() = 'dueno');

-- marcas y canales: todos leen, solo el dueño modifica
create policy marcas_ver on public.marcas for select to authenticated
  using (public.mi_rol() is not null);
create policy marcas_dueno on public.marcas for all to authenticated
  using (public.mi_rol() = 'dueno') with check (public.mi_rol() = 'dueno');

create policy canales_ver on public.canales for select to authenticated
  using (public.mi_rol() is not null);
create policy canales_dueno on public.canales for all to authenticated
  using (public.mi_rol() = 'dueno') with check (public.mi_rol() = 'dueno');

-- proveedores e insumos: todos leen, gestión modifica
create policy proveedores_ver on public.proveedores for select to authenticated
  using (public.mi_rol() is not null);
create policy proveedores_gestion on public.proveedores for all to authenticated
  using (public.es_gestion()) with check (public.es_gestion());

create policy insumos_ver on public.insumos for select to authenticated
  using (public.mi_rol() is not null);
create policy insumos_gestion on public.insumos for all to authenticated
  using (public.es_gestion()) with check (public.es_gestion());

-- productos, recetas y precios: solo gestión (el empleado no ve costos ni precios)
create policy productos_gestion on public.productos for all to authenticated
  using (public.es_gestion()) with check (public.es_gestion());
create policy receta_items_gestion on public.receta_items for all to authenticated
  using (public.es_gestion()) with check (public.es_gestion());
create policy precios_gestion on public.precios for all to authenticated
  using (public.es_gestion()) with check (public.es_gestion());

-- compras: el empleado puede ver y cargar; borrar solo gestión
create policy compras_ver on public.compras for select to authenticated
  using (public.mi_rol() is not null);
create policy compras_cargar on public.compras for insert to authenticated
  with check (public.mi_rol() is not null);
create policy compras_editar on public.compras for update to authenticated
  using (public.mi_rol() is not null) with check (public.mi_rol() is not null);
create policy compras_borrar on public.compras for delete to authenticated
  using (public.es_gestion());

create policy compra_items_ver on public.compra_items for select to authenticated
  using (public.mi_rol() is not null);
create policy compra_items_cargar on public.compra_items for insert to authenticated
  with check (public.mi_rol() is not null);
create policy compra_items_editar on public.compra_items for update to authenticated
  using (public.mi_rol() is not null) with check (public.mi_rol() is not null);
create policy compra_items_borrar on public.compra_items for delete to authenticated
  using (public.es_gestion());

-- cheques y gastos: solo gestión
create policy cheques_gestion on public.cheques for all to authenticated
  using (public.es_gestion()) with check (public.es_gestion());
create policy gastos_gestion on public.gastos for all to authenticated
  using (public.es_gestion()) with check (public.es_gestion());

-- =========================================================
-- Datos iniciales
-- =========================================================
insert into public.marcas (nombre, grupo, aplica_regalia) values
  ('Green Boom', 'Boom', true),
  ('Wrap Boom', 'Boom', true),
  ('Panino', null, true),
  ('Nino', null, true),
  ('Goat', null, true),
  ('La Rebozada', null, false)
on conflict (nombre) do nothing;

insert into public.canales (codigo, nombre, comision_pct, comision_iva_pct) values
  ('mostrador', 'Mostrador', 0, 21),
  ('pedidosya', 'PedidosYa', 18, 21)
on conflict (codigo) do nothing;
