'use client';

// Ingreso: correo, código de seis dígitos y «Ver como». Portada con la forma de /app (texto sobre papel,
// ilustración a la derecha). Paso «enviado» con «Usar otro correo»: portado de
// numerologia/web/src/components/cuenta/FormularioEntrar.tsx:55-74 (texto en messages/es.json:306).
import { CaretRight } from '@phosphor-icons/react';
import { useId, useState } from 'react';
import { useLang, type Lang } from '@/lib/i18n';
import type { Rol } from '@/lib/lab/three-step';
import { ABEJAS } from './arte';
import AvisoDemo from './comun/AvisoDemo';
import { Escena } from './comun/Camino';
import { estiloEscena } from './comun/escena';
import FilaEstado from './FilaEstado';
import { Cabecera } from './Marco';
import { useMaqueta } from './useMaqueta';

const roles: { rol: Rol; titulo: string; texto: string; abeja: string }[] = [
  { rol: 'operador', titulo: 'Operador', texto: 'Eliana Brumaclara · Transporte', abeja: ABEJAS.operadora },
  { rol: 'instructor', titulo: 'Instructor', texto: 'Gabriel Laderalba · Transporte', abeja: ABEJAS.instructora },
  { rol: 'jefatura', titulo: 'Jefatura', texto: 'Mara Cumbreluz · Transporte', abeja: ABEJAS.jefatura },
];
const rolesEn: typeof roles = [
  { rol: 'operador', titulo: 'Operator', texto: 'Eliana Brumaclara · Haulage', abeja: ABEJAS.operadora },
  { rol: 'instructor', titulo: 'Instructor', texto: 'Gabriel Laderalba · Haulage', abeja: ABEJAS.instructora },
  { rol: 'jefatura', titulo: 'Supervisor', texto: 'Mara Cumbreluz · Haulage', abeja: ABEJAS.jefatura },
];

const es = {
  marca: 'Minería',
  frase: 'Trazabilidad de la instrucción minera: lo que cada persona aprende queda firmado por quien lo enseña y por quien lo valida.',
  correoMal: 'Escribe un correo con el formato nombre@dominio.cl.',
  correo: 'Correo',
  enviarCodigo: 'Enviar código',
  codigoMal: 'El código tiene seis dígitos.',
  codigo: 'Código',
  enviado: (correo: string) => <>Enviado a {correo}. Sirve cualquier código de seis dígitos.</>,
  entrar: 'Entrar',
  otroCorreo: 'Usar otro correo',
  verComo: 'Ver como',
  sinCuenta: 'Sin cuenta',
  verificar: 'Verificar un certificado',
  roles,
};
const en: typeof es = {
  marca: 'Mining',
  frase: 'Mining training you can trace: what each person learns is signed by whoever teaches it and by whoever validates it.',
  correoMal: 'Write an email in the form name@domain.com.',
  correo: 'Email',
  enviarCodigo: 'Send code',
  codigoMal: 'The code has six digits.',
  codigo: 'Code',
  enviado: (correo: string) => <>Sent to {correo}. Any six-digit code works.</>,
  entrar: 'Sign in',
  otroCorreo: 'Use another email',
  verComo: 'View as',
  sinCuenta: 'Without an account',
  verificar: 'Verify a certificate',
  roles: rolesEn,
};
const COPY: Record<Lang, typeof es> = { es, en };

export default function Ingreso() {
  const { cambiarRol, lista } = useMaqueta();
  const [paso, setPaso] = useState<'correo' | 'codigo' | 'roles'>('correo');
  const [correo, setCorreo] = useState('');
  const [codigo, setCodigo] = useState('');
  const [error, setError] = useState('');
  const id = useId();
  const t = COPY[useLang()];

  return <div className="v-app m2 m2-publica m2-ingreso" style={estiloEscena(false)} data-escena="protagonista" data-maqueta-lista={lista || undefined}>
    <Cabecera conPildora={false} />
    <div role="main" className="v-main m2-main">
      <div className="m2-tarjeta">
        {/* Una sola tarjeta sobre la escena: el arte arriba, y dentro el título, un campo y un botón (acuerdo, punto 10). */}
        <Escena titulo="m2-portada-titulo" abeja="saludo" clase="m2-ingreso-tarjeta">
        <AvisoDemo ingreso />
        <h1 id="m2-portada-titulo" data-titulo-seccion tabIndex={-1}>Vespi <span className="m2-acento">{t.marca}</span></h1>
        <p className="m2-ingreso-frase">{t.frase}</p>

        {paso === 'correo' && <form className="m2-formulario" noValidate onSubmit={evento => {
          evento.preventDefault();
          if (!/^\S+@\S+\.\S+$/.test(correo.trim())) { setError(t.correoMal); return; }
          setError('');
          setPaso('codigo');
        }}>
          <div className="m2-campo">
            <label htmlFor={id + 'correo'}>{t.correo}</label>
            <input id={id + 'correo'} type="email" inputMode="email" autoComplete="email" value={correo}
              aria-invalid={error ? true : undefined} aria-describedby={error ? id + 'error' : undefined}
              onChange={evento => setCorreo(evento.target.value)} />
            {error && <p id={id + 'error'} className="m2-error" role="alert">{error}</p>}
          </div>
          <button type="submit" className="mobile-action">{t.enviarCodigo}</button>
        </form>}

        {paso === 'codigo' && <form className="m2-formulario" noValidate onSubmit={evento => {
          evento.preventDefault();
          if (codigo.length !== 6) { setError(t.codigoMal); return; }
          setError('');
          setPaso('roles');
        }}>
          <div className="m2-campo">
            <label htmlFor={id + 'codigo'}>{t.codigo}</label>
            <input id={id + 'codigo'} className="m2-codigo" inputMode="numeric" autoComplete="one-time-code" value={codigo}
              aria-invalid={error ? true : undefined} aria-describedby={id + 'ayuda' + (error ? ' ' + id + 'error' : '')}
              onChange={evento => setCodigo(evento.target.value.replace(/\D/g, '').slice(0, 6))} />
            <p id={id + 'ayuda'} className="m2-nota">{t.enviado(correo)}</p>
            {error && <p id={id + 'error'} className="m2-error" role="alert">{error}</p>}
          </div>
          <div className="m2-acciones m2-ingreso-acciones">
            <button type="submit" className="mobile-action">{t.entrar}</button>
            <button type="button" className="m2-texto" onClick={() => { setPaso('correo'); setCodigo(''); setError(''); }}>{t.otroCorreo}</button>
          </div>
        </form>}

        {paso === 'roles' && <section className="v-bloque" aria-labelledby={id + 'ver'}>
          <h2 id={id + 'ver'}>{t.verComo}</h2>
          <ul className="v-filas">
            {t.roles.map(({ rol, titulo, texto, abeja }) => <li className="v-fila m2-fila-rol" key={rol}>
              {/* eslint-disable-next-line @next/next/no-img-element -- sticker local de la marca, aprobado (arte/index.ts) */}
              <img src={abeja} alt="" width={56} height={56} decoding="async" />
              <FilaEstado marca="neutra" texto={titulo} nota={texto} alTocar={() => cambiarRol(rol)} />
            </li>)}
          </ul>
        </section>}

        {/* Sin cuenta: se llega desde la entrada, antes de pedir el correo. */}
        {/* Solo antes de entrar: en «Ver como» ya no hace falta, y debajo de la lista de roles quedaba un divisor suelto. */}
        {paso !== 'roles' && <nav className="m2-ingreso-pie" aria-label={t.sinCuenta}>
          <a className="m2-texto" href="?verificar=buscar">{t.verificar}<CaretRight aria-hidden="true" size={16} /></a>
        </nav>}
        </Escena>
      </div>
    </div>
  </div>;
}
