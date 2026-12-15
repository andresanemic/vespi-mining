'use client';

// Marco de la maqueta. Replica la forma de /app (shell/AppShell.tsx en master: cabecera de una fila,
// botón de preferencias con ThemeSwitch, barra lateral en escritorio y pestañas abajo en el teléfono)
// con sus mismas clases (shell.css), sin importar AppShell, que está cableado a Contributions.
// Foco según la entrada: portado de src/app/virus/VirusDesktop.tsx:304 y virus.css:5.
// Menú de la píldora: portado de MenuRol en V1/Workspace.tsx:18-50 (Escape devuelve el foco
// al botón; elegir un destino deja el foco en la página nueva); estado explícito de abierto/cerrado
// como referencia de playground/patrones/19-meridian-saas-hero/main.js:1-29.
import { CaretDown, SlidersHorizontal, type Icon } from '@phosphor-icons/react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import ThemeSwitch from '@/components/ThemeSwitch';
import { useLang, type Lang } from '@/lib/i18n';
import type { Rol } from '@/lib/lab/three-step';
import { alDia } from '@/lib/lab/v2/indicadores';
import { FECHA_MAQUETA } from '@/lib/lab/v2/datos';
import { estiloEscena } from './comun/escena';
import Hoja from './Hoja';
import SelectorIdioma, { IdiomaEnPanel } from './comun/SelectorIdioma';
import { NOMBRE_ROL, useMaqueta, useReiniciar } from './useMaqueta';
import { reiniciarVisita } from './comun/firmas';

export type Pestana = { id: string; etiqueta: string; corta?: string; icono: Icon };

// The frame's own text. The Spanish is the text the app already had, byte for byte.
const es = {
  verComo: 'Ver como',
  verComoRol: (rol: string) => 'Ver como: ' + rol,
  firmaEnCurso: 'Hay una firma en curso. Podrás cambiar de rol cuando termine.',
  guia: 'Guía',
  reiniciar: 'Reiniciar recorrido',
  reiniciarTexto: 'Se abre una visita nueva, con cuentas y llaves de acceso nuevas, y este recorrido vuelve a su inicio. Lo firmado queda en la red de pruebas de Stellar, y las llaves de acceso que creaste siguen en este dispositivo.',
  cancelar: 'Cancelar',
  apariencia: 'Ajustes de apariencia',
  marca: 'Vespi Minería',
  palabraMarca: 'Minería',
  secciones: 'Secciones',
};
const en: typeof es = {
  verComo: 'View as',
  verComoRol: (rol: string) => 'View as: ' + rol,
  firmaEnCurso: 'A signature is in progress. You can switch roles when it finishes.',
  guia: 'Guide',
  reiniciar: 'Restart the tour',
  reiniciarTexto: 'A new visit opens, with new accounts and new passkeys, and this tour goes back to its start. What you signed stays on the Stellar testnet, and the passkeys you created stay on this device.',
  cancelar: 'Cancel',
  apariencia: 'Appearance settings',
  marca: 'Vespi Mining',
  palabraMarca: 'Mining',
  secciones: 'Sections',
};
const COPY: Record<Lang, typeof es> = { es, en };

export function hrefDe(rol: Rol, seccion: string, detalle?: string | null) {
  const params = new URLSearchParams({ rol });
  if (seccion !== 'inicio') params.set('seccion', seccion);
  if (detalle) params.set('detalle', detalle);
  return '?' + params.toString();
}

/** Un menú de la cabecera se cierra al tocar fuera de él, y al abrir otro. En iOS tocar un lugar que no recibe foco
 * no produce un «blur» con destino, así que el cierre por foco no alcanzaba. */
function useCerrarAlTocarFuera(menu: { current: HTMLDetailsElement | null }) {
  useEffect(() => {
    const cerrar = (evento: Event) => {
      const abierto = menu.current;
      if (abierto?.open && evento.target instanceof Node && !abierto.contains(evento.target)) abierto.open = false;
    };
    document.addEventListener('pointerdown', cerrar, true);
    return () => document.removeEventListener('pointerdown', cerrar, true);
  }, [menu]);
}

function MenuPildora() {
  const { rol, cambiarRol, firmando, ir, abrir } = useMaqueta();
  const lang = useLang();
  const t = COPY[lang];
  const nombreRol = NOMBRE_ROL[lang];
  const reiniciar = useReiniciar();
  const menu = useRef<HTMLDetailsElement>(null);
  useCerrarAlTocarFuera(menu);
  const [confirmar, setConfirmar] = useState(false);
  if (!rol) return null;
  const completo = t.verComoRol(nombreRol[rol]);
  function cerrar(volverFoco = true) {
    if (!menu.current) return;
    menu.current.open = false;
    if (volverFoco) menu.current.querySelector('summary')?.focus();
  }
  return <>
    <details className="m2-pildora" ref={menu} onKeyDown={evento => {
      if (evento.key === 'Escape' && menu.current?.open) { evento.stopPropagation(); cerrar(); }
    }} onBlur={evento => {
      if (evento.relatedTarget && !evento.currentTarget.contains(evento.relatedTarget)) evento.currentTarget.open = false;
    }}>
      <summary aria-label={completo}>
        <span aria-hidden="true">{nombreRol[rol]}</span>
        <CaretDown size={14} weight="bold" aria-hidden="true" />
      </summary>
      <div className="m2-pildora-menu">
        {firmando && <p className="m2-nota" role="status">{t.firmaEnCurso}</p>}
        <p className="m2-pildora-grupo" id="m2-ver-como">{t.verComo}</p>
        <div role="group" aria-labelledby="m2-ver-como">
          {(['operador', 'instructor', 'jefatura'] as const).map(opcion => <button key={opcion} type="button"
            aria-pressed={opcion === rol} disabled={firmando}
            onClick={() => { cerrar(opcion === rol); if (opcion !== rol) cambiarRol(opcion); }}>
            {nombreRol[opcion]}
          </button>)}
        </div>
        <button type="button" className="m2-pildora-reiniciar" onClick={() => { cerrar(false); abrir('guia'); }}>{t.guia}</button>
        <button type="button" className="m2-pildora-reiniciar" disabled={firmando} onClick={() => { cerrar(false); setConfirmar(true); }}>
          {t.reiniciar}
        </button>
      </div>
    </details>
    {confirmar && <Hoja titulo={t.reiniciar} animar onCerrar={() => setConfirmar(false)}>
      <p>{t.reiniciarTexto}</p>
      <div className="m2-acciones">
        <button type="button" className="mobile-action" onClick={async () => { await reiniciarVisita(); reiniciar(); setConfirmar(false); ir('inicio'); }}>{t.reiniciar}</button>
        <button type="button" className="m2-texto" data-cerrar-hoja>{t.cancelar}</button>
      </div>
    </Hoja>}
  </>;
}

function Preferencias({ idioma }: { idioma: boolean }) {
  const lang = useLang();
  const panel = useRef<HTMLDetailsElement>(null);
  useCerrarAlTocarFuera(panel);
  return <details className="v-preferencias m2-preferencias" ref={panel} onKeyDown={evento => {
    if (evento.key === 'Escape' && panel.current?.open) { panel.current.open = false; panel.current.querySelector('summary')?.focus(); }
  }} onBlur={evento => {
    if (evento.relatedTarget && !evento.currentTarget.contains(evento.relatedTarget)) evento.currentTarget.open = false;
  }}>
    <summary aria-label={COPY[lang].apariencia}><SlidersHorizontal aria-hidden="true" size={21} /></summary>
    <div className="v-preferencias-panel">
      <ThemeSwitch lang={lang} />
      {/* Under 375 px the language moves here: the header has no room next to the role pill. */}
      {idioma && <IdiomaEnPanel />}
    </div>
  </details>;
}

export function Cabecera({ conPildora = true }: { conPildora?: boolean }) {
  const t = COPY[useLang()];
  return <header className="v-top m2-top" data-con-pildora={conPildora || undefined}>
    <span className="v-brand m2-marca" role="img" aria-label={t.marca}>
      <span className="contributions-wordmark" aria-hidden="true"><span>{t.palabraMarca}</span></span>
    </span>
    <div className="v-top-controles">
      <SelectorIdioma />
      {conPildora && <MenuPildora />}
      <Preferencias idioma={conPildora} />
    </div>
  </header>;
}

export default function Marco({ pestanas, activa, children }: {
  pestanas: Pestana[];
  activa: string;
  children: ReactNode;
}) {
  const { rol, ir, seccion, detalle, lista, estado, personaId } = useMaqueta();
  const t = COPY[useLang()];
  const primera = useRef(true);
  const anterior = useRef(`${rol}|${seccion}`);
  useEffect(() => {
    // Al cambiar de pestaña o de rol el foco va al título de la sección, como #mobile-heading en /app.
    if (primera.current) { primera.current = false; return; }
    if (detalle) return;
    // Solo al cambiar de sección o de rol. Cerrar una hoja deja la pantalla donde estaba: antes volvía arriba cada vez
    const lugar = `${rol}|${seccion}`;
    if (lugar === anterior.current) return;
    anterior.current = lugar;
    document.querySelector<HTMLElement>('[data-titulo-seccion]')?.focus({ preventScroll: true });
    window.scrollTo({ top: 0 });
    // En el teléfono quien desplaza es el contenido, no la ventana.
    document.querySelector('.v-main')?.scrollTo({ top: 0 });
  }, [seccion, rol, detalle]);
  if (!rol) return null;
  // El color de cada pestaña es el de /app (`data-section` en shell/organic-ui.css): ámbar, verde azulado y verde;
  // la tercera pestaña lleva el naranja del chaleco, que /app no tiene porque solo usa tres.
  const acentos = ['inicio', 'aportes', 'tercera', 'perfil'];
  const enlaces = (clase: string) => pestanas.map(({ id, etiqueta, corta, icono: Icono }, i) =>
    <a key={id} href={hrefDe(rol, id)} data-seccion={id} data-section={id === 'perfil' ? 'perfil' : acentos[i]} aria-label={corta ? etiqueta : undefined} aria-current={id === activa ? 'page' : undefined} className={clase}
      onClick={evento => {
        if (evento.metaKey || evento.ctrlKey || evento.shiftKey || evento.altKey) return;
        evento.preventDefault();
        // Tocar la pestaña en la que ya estás vuelve arriba.
        if (id === activa && !detalle) {
          const suave = !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
          document.querySelector('.v-main')?.scrollTo({ top: 0, behavior: suave ? 'smooth' : 'auto' });
          window.scrollTo({ top: 0, behavior: suave ? 'smooth' : 'auto' });
          return;
        }
        ir(id);
      }}>
      <Icono aria-hidden="true" size={22} weight={id === activa ? 'fill' : 'regular'} />{corta ? <><span className="m2-largo">{etiqueta}</span><span className="m2-corto">{corta}</span></> : <span>{etiqueta}</span>}
    </a>);
  // La escena aparece una vez y solo donde es protagonista: en el Inicio. Las pantallas de trabajo van sobre papel.
  const enInicio = seccion === 'inicio';
  const estaAlDia = lista && alDia(personaId, rol, estado, FECHA_MAQUETA);
  return <div className="v-app m2" style={estiloEscena(estaAlDia)} data-escena={enInicio ? 'protagonista' : undefined} data-input="pointer" data-maqueta-lista={lista || undefined}
    onPointerDownCapture={evento => { evento.currentTarget.dataset.input = 'pointer'; }}
    onClickCapture={evento => { if (evento.detail > 0) evento.currentTarget.dataset.input = 'pointer'; }}
    onKeyDownCapture={evento => { if (evento.key === 'Tab' || evento.key.startsWith('Arrow') || evento.key === 'Enter' || evento.key === ' ') evento.currentTarget.dataset.input = 'keyboard'; }}>
    <Cabecera />
    <aside className="v-lateral m2-lateral">
      <nav aria-label={t.secciones}>{enlaces('')}</nav>
    </aside>
    <div role="main" className="v-main m2-main" id="m2-contenido">
      <div className="m2-tarjeta">{children}</div>
    </div>
    <nav className="v-tabs m2-tabs" aria-label={t.secciones}>{enlaces('')}</nav>
  </div>;
}
