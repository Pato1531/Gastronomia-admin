import type { Metadata } from "next";
import { Inter } from "next/font/google";
import "./globals.css";
import { AppShell } from "@/components/app-shell";
import { getPerfil } from "@/lib/perfil";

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
  const perfil = await getPerfil();

  return (
    <html lang="es" className={inter.variable}>
      <body className="font-sans">
        <AppShell rol={perfil?.rol ?? null}>{children}</AppShell>
      </body>
    </html>
  );
}
