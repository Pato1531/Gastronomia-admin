# Boom · Administración

Sistema administrativo y operativo de las marcas: cheques (ECHEQ), proveedores, compras, insumos, productos con costo de receta y margen bruto por marca.

**Estado actual:** primera entrega de interfaz (UI) con datos de ejemplo. Todavía no está conectada la base de datos ni hay login. Los módulos Cheques, Proveedores, Compras, Insumos, Productos y Configuración muestran "Pendiente".

## Stack

- Next.js 15 (App Router) + TypeScript
- Tailwind CSS v4
- Supabase (Postgres) — se conecta en la siguiente etapa
- Desplegado en Vercel

## Desarrollo local (opcional)

Requiere Node.js 20 o superior.

```bash
npm install
npm run dev
```

Abrí http://localhost:3000

## Paso a paso: GitHub

1. En github.com, crear un repositorio **privado** llamado `Gastronomia-admin`. No marcar "Add a README" ni ".gitignore" (ya los tiene el proyecto).
2. Descomprimir el ZIP. Abrir una terminal dentro de la carpeta `Gastronomia-admin`.
3. Ejecutar:

```bash
git init
git add .
git commit -m "Primera entrega de UI"
git branch -M main
git remote add origin https://github.com/TU_USUARIO/Gastronomia-admin.git
git push -u origin main
```

Reemplazar `TU_USUARIO` por tu usuario de GitHub.

**Importante:** nunca subas archivos `.env` ni claves de Supabase al repositorio. El `.gitignore` ya los excluye.

## Paso a paso: Supabase

Esta etapa no es obligatoria para ver la UI. Dejala lista para cuando conectemos la base.

1. Entrar a supabase.com e iniciar sesión con GitHub.
2. **New project**. Nombre: `Gastronomia-admin`. Región: South America (São Paulo), la más cercana. Plan: Free.
3. Definir una contraseña de base de datos y **guardarla en un gestor de contraseñas**. Supabase no la vuelve a mostrar.
4. Esperar a que termine el aprovisionamiento (uno o dos minutos).
5. Ir a **Project Settings → API** y copiar:
   - **Project URL**
   - **anon public key**

   No copiar la `service_role` key en ningún lado del frontend.
6. Guardar ambos valores para el paso de Vercel.

**Recordatorio de backups:** en el plan gratuito no hay backups automáticos. Exportar la base de forma periódica queda a cargo tuyo, como definiste.

## Paso a paso: Vercel

1. Entrar a vercel.com e iniciar sesión con GitHub.
2. **Add New → Project**.
3. Buscar `Gastronomia-admin` en la lista y pulsar **Import**. Si no aparece, pulsar "Adjust GitHub App Permissions" y dar acceso al repositorio.
4. Configuración: el framework debe detectarse como **Next.js**. Dejar los valores por defecto.
5. **Environment Variables**: por ahora no hace falta ninguna. Cuando conectemos Supabase, agregar:
   - `NEXT_PUBLIC_SUPABASE_URL` → Project URL
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY` → anon public key
6. Pulsar **Deploy**. Al terminar, Vercel muestra la URL del sitio.
7. Cada `git push` a `main` vuelve a desplegar automáticamente.

**Sobre el plan:** Vercel ofrece el plan Hobby sin costo, que está pensado para uso no comercial. Revisá los términos vigentes antes de cargar datos reales del negocio. Es tu decisión, y queda registrada como tal.

## Antes de cargar datos reales

- Activar autenticación y reglas de acceso (RLS) por rol. Hoy la UI no tiene login.
- Definir la política de backup y quién la ejecuta.
- Revisar la seguridad de cada despliegue antes de subirlo a producción.

## Base de datos (Supabase)

1. En Supabase, abrir **SQL Editor → New query**.
2. Pegar el contenido de `supabase/migrations/0001_schema.sql` y ejecutar **Run**.
3. Crear el usuario dueño: **Authentication → Users → Add user → Create new user**. Copiar su **UID**.
4. En el SQL Editor, asociar ese usuario al rol dueño (reemplazar el UID y el nombre):

```sql
insert into public.perfiles (id, nombre, rol)
values ('UID-DEL-USUARIO', 'Patricio', 'dueno');
```

Los usuarios de Administrativa y Empleado se crean igual, con su rol correspondiente.
