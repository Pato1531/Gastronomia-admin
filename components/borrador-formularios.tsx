"use client";

import { Suspense, useEffect } from "react";
import { usePathname, useSearchParams } from "next/navigation";

// Guarda lo que se escribe en los formularios de la app (en la sesión del navegador) y lo vuelve a poner
// cuando una acción devuelve un error, así no hay que cargar todo de nuevo. Se borra cuando la acción sale bien.
// Los campos dentro de [data-borrador-omitir] los maneja cada componente por su cuenta.

type Campo = HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;

const PREFIJO = "borrador:";
const EXCLUIDOS = ["hidden", "password", "file", "submit", "button", "reset", "image"];

/** Formularios que se envían por POST y tienen campos con nombre (el de cerrar sesión no tiene). */
function formulariosGuardables(): HTMLFormElement[] {
  return Array.from(document.forms).filter(
    (f) => f.method.toLowerCase() === "post" && f.querySelector("[name]") !== null,
  );
}

function camposDe(form: HTMLFormElement): Campo[] {
  return Array.from(form.elements).filter((el): el is Campo => {
    if (!(el instanceof HTMLInputElement || el instanceof HTMLSelectElement || el instanceof HTMLTextAreaElement)) return false;
    if (!el.name || el.closest("[data-borrador-omitir]")) return false;
    return !(el instanceof HTMLInputElement && EXCLUIDOS.includes(el.type));
  });
}

function claveDe(form: HTMLFormElement): string | null {
  const i = formulariosGuardables().indexOf(form);
  return i < 0 ? null : `${PREFIJO}${location.pathname}#${i}`;
}

function guardar(form: HTMLFormElement) {
  const clave = claveDe(form);
  if (!clave) return;
  const datos: Record<string, string | boolean> = {};
  for (const el of camposDe(form)) {
    datos[el.name] = el instanceof HTMLInputElement && el.type === "checkbox" ? el.checked : el.value;
  }
  try {
    sessionStorage.setItem(clave, JSON.stringify(datos));
  } catch {
    // Sin espacio en la sesión: el formulario sigue funcionando, solo que sin borrador.
  }
}

function restaurar(form: HTMLFormElement) {
  const clave = claveDe(form);
  if (!clave) return;
  const guardado = sessionStorage.getItem(clave);
  if (!guardado) return;
  let datos: Record<string, string | boolean>;
  try {
    datos = JSON.parse(guardado);
  } catch {
    return;
  }
  for (const el of camposDe(form)) {
    if (!(el.name in datos)) continue;
    const v = datos[el.name];
    if (el instanceof HTMLInputElement && el.type === "checkbox") el.checked = v === true;
    else if (typeof v === "string") el.value = v;
  }
}

function borrarDelPath() {
  const prefijo = `${PREFIJO}${location.pathname}#`;
  for (let i = sessionStorage.length - 1; i >= 0; i--) {
    const k = sessionStorage.key(i);
    if (k?.startsWith(prefijo)) sessionStorage.removeItem(k);
  }
}

function BorradorInterno() {
  const pathname = usePathname();
  const search = useSearchParams();
  const error = search.get("error");
  const ok = search.get("ok");

  // Guarda cada cambio de cualquier formulario de la pantalla.
  useEffect(() => {
    const alCambiar = (e: Event) => {
      const form = (e.target as Element | null)?.closest?.("form");
      if (form instanceof HTMLFormElement) guardar(form);
    };
    document.addEventListener("input", alCambiar);
    document.addEventListener("change", alCambiar);
    return () => {
      document.removeEventListener("input", alCambiar);
      document.removeEventListener("change", alCambiar);
    };
  }, []);

  // Con error: vuelve a poner lo escrito. Con ok: la carga salió bien, se borra el borrador de esta pantalla.
  useEffect(() => {
    if (ok) {
      borrarDelPath();
      return;
    }
    if (error) formulariosGuardables().forEach(restaurar);
  }, [pathname, error, ok]);

  return null;
}

export function BorradorFormularios() {
  return (
    <Suspense fallback={null}>
      <BorradorInterno />
    </Suspense>
  );
}
