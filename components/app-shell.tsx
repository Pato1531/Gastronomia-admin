"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Boxes,
  LayoutDashboard,
  Receipt,
  Settings,
  ShoppingBag,
  Truck,
  UtensilsCrossed,
} from "lucide-react";

const NAV = [
  { href: "/", label: "Resumen", icon: LayoutDashboard },
  { href: "/cheques", label: "Cheques", icon: Receipt },
  { href: "/proveedores", label: "Proveedores", icon: Truck },
  { href: "/compras", label: "Compras", icon: ShoppingBag },
  { href: "/insumos", label: "Insumos", icon: Boxes },
  { href: "/productos", label: "Productos y costos", icon: UtensilsCrossed },
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();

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
          {NAV.map(({ href, label, icon: Icon }) => {
            const active = pathname === href;
            return (
              <Link
                key={href}
                href={href}
                className={`flex items-center gap-3 rounded-md px-3 py-2 text-sm transition-colors duration-150 ${
                  active
                    ? "bg-petrol-soft font-medium text-forest"
                    : "text-ink-muted hover:bg-canvas hover:text-ink"
                }`}
              >
                <Icon className="size-4" strokeWidth={1.75} />
                {label}
              </Link>
            );
          })}
        </nav>

        <Link
          href="/configuracion"
          className="flex items-center gap-3 rounded-md px-3 py-2 text-sm text-ink-muted transition-colors duration-150 hover:bg-canvas hover:text-ink"
        >
          <Settings className="size-4" strokeWidth={1.75} />
          Configuración
        </Link>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        {/* Navegación: celular */}
        <nav className="flex gap-1 overflow-x-auto border-b border-line bg-surface px-4 py-2.5 md:hidden">
          {NAV.map(({ href, label }) => {
            const active = pathname === href;
            return (
              <Link
                key={href}
                href={href}
                className={`shrink-0 rounded-md px-3 py-1.5 text-sm transition-colors ${
                  active
                    ? "bg-petrol-soft font-medium text-forest"
                    : "text-ink-muted"
                }`}
              >
                {label}
              </Link>
            );
          })}
        </nav>

        <main className="mx-auto w-full max-w-6xl px-5 py-8 lg:px-10 lg:py-10">
          {children}
        </main>
      </div>
    </div>
  );
}
