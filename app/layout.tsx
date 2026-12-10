import type { Metadata } from "next";
import { Inter } from "next/font/google";
import "./globals.css";
import { AppShell } from "@/components/app-shell";
import { getSesion } from "@/lib/perfil";
import { AvisoArmado } from "@/components/aviso-armado";
import { BorradorFormularios } from "@/components/borrador-formularios";

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
  display: "swap",
});

export const metadata: Metadata = {
  title: "Boom · Administración",
  description: "Cheques, proveedores, compras y costos por marca",
};

export default async function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const sesion = await getSesion();

  return (
    <html lang="es" className={inter.variable}>
      <body className="font-sans">
        <AppShell rol={sesion?.perfil?.rol ?? null} email={sesion?.email ?? null}>{children}</AppShell>
        <BorradorFormularios />
        {sesion?.perfil?.rol === "administrativa" && <AvisoArmado />}
      </body>
    </html>
  );
}
