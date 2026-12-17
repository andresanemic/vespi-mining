'use client';

import { CaretRight } from '@phosphor-icons/react';
import { useId, useState } from 'react';
import { useLang, type Lang } from '@/lib/i18n';
import type { ViewRole } from '@/lib/lab/v2/roles-vista';
import { ABEJAS } from './arte';
import AvisoDemo from './comun/AvisoDemo';
import { Escena } from './comun/Camino';
import { estiloEscena } from './comun/escena';
import FilaEstado from './FilaEstado';
import { Cabecera } from './Marco';
import { useMaqueta } from './useMaqueta';

const roles: { rol: ViewRole; titulo: string; texto: string; abeja: string }[] = [
  { rol: 'operador', titulo: 'Operador', texto: 'Eliana Brumaclara · Transporte', abeja: ABEJAS.operadora },
  { rol: 'instructor', titulo: 'Instructor', texto: 'Gabriel Laderalba · Transporte', abeja: ABEJAS.instructora },
  { rol: 'jefatura', titulo: 'Jefatura', texto: 'Mara Cumbreluz · Transporte', abeja: ABEJAS.jefatura },
  { rol: 'contratista', titulo: 'Contratista', texto: 'Transportes Nubarrosa', abeja: ABEJAS.jefatura },
  { rol: 'mandante', titulo: 'Mandante', texto: 'Faena Piedralumbre', abeja: ABEJAS.jefatura },
];
const rolesEn: typeof roles = [
  { rol: 'operador', titulo: 'Operator', texto: 'Eliana Brumaclara · Haulage', abeja: ABEJAS.operadora },
  { rol: 'instructor', titulo: 'Instructor', texto: 'Gabriel Laderalba · Haulage', abeja: ABEJAS.instructora },
  { rol: 'jefatura', titulo: 'Supervisor', texto: 'Mara Cumbreluz · Haulage', abeja: ABEJAS.jefatura },
  { rol: 'contratista', titulo: 'Contractor', texto: 'Transportes Nubarrosa', abeja: ABEJAS.jefatura },
  { rol: 'mandante', titulo: 'Principal', texto: 'Faena Piedralumbre', abeja: ABEJAS.jefatura },
];

const es = {
  marca: 'Minería',
  frase: 'Trazabilidad de la instrucción minera: lo que cada persona aprende queda firmado por quien lo enseña y por quien lo valida.',
  entrar: 'Entrar a la demo',
  verComo: 'Ver como',
  sinCuenta: 'Sin cuenta',
  verificar: 'Verificar un certificado',
  roles,
};
const en: typeof es = {
  marca: 'Mining',
  frase: 'Mining training you can trace: what each person learns is signed by whoever teaches it and by whoever validates it.',
  entrar: 'Enter the demo',
  verComo: 'View as',
  sinCuenta: 'Without an account',
  verificar: 'Verify a certificate',
  roles: rolesEn,
};
const COPY: Record<Lang, typeof es> = { es, en };

export default function Ingreso() {
  const { cambiarRol, lista } = useMaqueta();
  const [eligiendoRol, setEligiendoRol] = useState(false);
  const id = useId();
  const t = COPY[useLang()];

  return <div className="v-app m2 m2-publica m2-ingreso" style={estiloEscena(false)} data-escena="protagonista" data-maqueta-lista={lista || undefined}>
    <Cabecera conPildora={false} />
    <div role="main" className="v-main m2-main">
      <div className="m2-tarjeta">
        <Escena titulo="m2-portada-titulo" abeja="saludo" clase="m2-ingreso-tarjeta">
        <AvisoDemo />
        <h1 id="m2-portada-titulo" data-titulo-seccion tabIndex={-1}>Vespi <span className="m2-acento">{t.marca}</span></h1>
        <p className="m2-ingreso-frase">{t.frase}</p>

        {!eligiendoRol && <button type="button" className="mobile-action" onClick={() => setEligiendoRol(true)}>{t.entrar}</button>}

        {eligiendoRol && <section className="v-bloque" aria-labelledby={id + 'ver'}>
          <h2 id={id + 'ver'}>{t.verComo}</h2>
          <ul className="v-filas">
            {t.roles.map(({ rol, titulo, texto, abeja }) => <li className="v-fila m2-fila-rol" key={rol}>
              {/* eslint-disable-next-line @next/next/no-img-element -- sticker local de la marca, aprobado (arte/index.ts) */}
              <img src={abeja} alt="" width={56} height={56} decoding="async" />
              <FilaEstado marca="neutra" texto={titulo} nota={texto} alTocar={() => cambiarRol(rol)} />
            </li>)}
          </ul>
        </section>}

        {!eligiendoRol && <nav className="m2-ingreso-pie" aria-label={t.sinCuenta}>
          <a className="m2-texto" href="?verificar=buscar">{t.verificar}<CaretRight aria-hidden="true" size={16} /></a>
        </nav>}
        </Escena>
      </div>
    </div>
  </div>;
}
