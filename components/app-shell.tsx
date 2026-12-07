"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Banknote,
  Boxes,
  ChartLine,
  FileText,
  Landmark,
  LayoutDashboard,
  LogOut,
  Receipt,
  Settings,
  ShoppingBag,
  Store,
  Truck,
  Wallet,
  UtensilsCrossed,
} from "lucide-react";
import { logout } from "@/app/login/actions";
// Solo tipo: no importa lib/perfil.ts en el cliente porque usa cookies del servidor.
import type { Rol } from "@/lib/perfil";

const ROL_LABEL: Record<Rol, string> = {
  dueno: "Dueño",
  administrativa: "Administrativa",
  empleado: "Empleado",
};

const NAV = [
  { href: "/", label: "Resumen", icon: LayoutDashboard, soloGestion: true },
  { href: "/cheques", label: "Cheques", icon: Receipt, soloGestion: true },
  { href: "/proveedores", label: "Proveedores", icon: Truck, soloGestion: false },
  { href: "/compras", label: "Compras", icon: ShoppingBag, soloGestion: false },
  { href: "/insumos", label: "Insumos", icon: Boxes, soloGestion: false },
  { href: "/productos", label: "Productos y costos", icon: UtensilsCrossed, soloGestion: true },
  { href: "/ventas", label: "Ventas", icon: Store, soloGestion: true },
  { href: "/cobros", label: "Cobros", icon: Wallet, soloGestion: true },
  { href: "/caja", label: "Caja proyectada", icon: Landmark, soloGestion: true, soloDueno: true },
  { href: "/gastos", label: "Gastos", icon: Banknote, soloGestion: true, soloDueno: true },
  { href: "/resultado", label: "Estado de resultado", icon: FileText, soloGestion: true, soloDueno: true },
  { href: "/metricas", label: "Métricas", icon: ChartLine, soloGestion: true, soloDueno: true },
];

export function AppShell({
  children,
  rol,
  email,
}: {
  children: React.ReactNode;
  rol: Rol | null;
  email: string | null;
}) {
  const pathname = usePathname();

  // La pantalla de login no lleva menú.
  if (pathname === "/login") return <>{children}</>;

  // Mismo criterio que puedeGestionar() en lib/perfil.ts.
  const gestion = rol === "dueno" || rol === "administrativa";
  // Finanzas (caja, gastos, resultado, métricas): solo dueño. Mismo criterio que puedeVerFinanzas().
  const items = NAV.filter(
    (item) => (!item.soloGestion || gestion) && (!item.soloDueno || rol === "dueno"),
  );

  const estaActivo = (href: string) =>
    href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(`${href}/`);

  return (
    <div className="flex min-h-screen">
      {/* Sidebar: escritorio */}
      <aside className="sticky top-0 hidden h-screen w-60 shrink-0 flex-col border-r border-line bg-surface px-3 py-5 md:flex">
        <div className="flex items-center gap-2.5 px-3 pb-7">
          <div className="grid size-7 place-items-center rounded-md bg-forest text-[13px] font-semibold text-white">
            B
          </div>
          <div className="leading-tight">
            <p className="text-sm font-semibold tracking-tight">Boom</p>
            <p className="text-xs text-ink-subtle">Administración</p>
          </div>
        </div>

        <nav className="flex flex-1 flex-col gap-0.5">
          {items.map(({ href, label, icon: Icon }) => (
            <Link
              key={href}
              href={href}
              className={`flex items-center gap-3 rounded-md px-3 py-2 text-sm transition-colors duration-150 ${
                estaActivo(href)
                  ? "bg-petrol-soft font-medium text-forest"
                  : "text-ink-muted hover:bg-canvas hover:text-ink"
              }`}
            >
              <Icon className="size-4" strokeWidth={1.75} />
              {label}
            </Link>
          ))}
        </nav>

        <Link
          href="/configuracion"
          className="flex items-center gap-3 rounded-md px-3 py-2 text-sm text-ink-muted transition-colors duration-150 hover:bg-canvas hover:text-ink"
        >
          <Settings className="size-4" strokeWidth={1.75} />
          Configuración
        </Link>

        <div className="mb-3 rounded-md bg-canvas px-3 py-2 text-xs">
          <p className="truncate font-medium text-ink">{email ?? "Sin sesión"}</p>
          <p className={rol ? "text-ink-muted" : "font-medium text-negative"}>
            {rol ? ROL_LABEL[rol] : "Sin perfil asignado. Avisá al dueño."}
          </p>
        </div>

        <form action={logout} className="mt-1">
          <button
            type="submit"
            className="flex w-full items-center gap-3 rounded-md px-3 py-2 text-left text-sm text-ink-muted transition-colors duration-150 hover:bg-canvas hover:text-ink"
          >
            <LogOut className="size-4" strokeWidth={1.75} />
            Cerrar sesión
          </button>
        </form>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        {/* Navegación: celular */}
        <nav className="flex items-center gap-1 overflow-x-auto border-b border-line bg-surface px-4 py-2.5 md:hidden">
          {items.map(({ href, label }) => (
            <Link
              key={href}
              href={href}
              className={`shrink-0 rounded-md px-3 py-1.5 text-sm transition-colors ${
                estaActivo(href) ? "bg-petrol-soft font-medium text-forest" : "text-ink-muted"
              }`}
            >
              {label}
            </Link>
          ))}
          <form action={logout} className="ml-auto shrink-0">
            <button type="submit" className="rounded-md px-3 py-1.5 text-sm text-ink-muted">
              Salir
            </button>
          </form>
        </nav>

        <main className="mx-auto w-full max-w-6xl px-5 py-8 lg:px-10 lg:py-10">
          {children}
        </main>
      </div>
    </div>
  );
}
