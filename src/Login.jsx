import { useState } from 'react';
import { startAuthentication } from '@simplewebauthn/browser';
import { pedirAPI, usarSesion, hayHuella } from './sesion.js';

const mensajeHuella = (e) =>
  e?.name === 'NotAllowedError' ? 'Se canceló la huella. Puedes intentar de nuevo.' : e?.message || 'No se pudo usar la huella.';

export default function Login({ alEntrar }) {
  const [modo, setModo] = useState('entrar'); // entrar | crear
  const [usuario, setUsuario] = useState('');
  const [clave, setClave] = useState('');
  const [clave2, setClave2] = useState('');
  const [error, setError] = useState('');
  const [cargando, setCargando] = useState(false);
  const [esperando, setEsperando] = useState(false);

  async function entrar(e) {
    e.preventDefault();
    setError('');
    if (modo === 'crear' && clave !== clave2) return setError('Las dos claves no son iguales.');
    setCargando(true);
    try {
      const s = await pedirAPI(modo === 'crear' ? '/crear-clave' : '/login', {
        cuerpo: { usuario: usuario.trim().toLowerCase(), clave },
        alEsperar: setEsperando,
      });
      usarSesion(s);
      alEntrar(s, { conClave: true });
    } catch (err) {
      setError(err.message);
    } finally {
      setCargando(false);
    }
  }

  async function entrarConHuella() {
    setError('');
    setCargando(true);
    try {
      const { opciones, estado } = await pedirAPI('/llave/opciones-entrada', { alEsperar: setEsperando });
      const respuesta = await startAuthentication({ optionsJSON: opciones });
      const s = await pedirAPI('/llave/entrar', { cuerpo: { respuesta, estado } });
      usarSesion(s);
      alEntrar(s, { conClave: false });
    } catch (err) {
      setError(mensajeHuella(err));
    } finally {
      setCargando(false);
    }
  }

  return (
    <div className="login">
      <form className="card login-caja aparece" onSubmit={entrar}>
        <p className="saludo">Mis gastos</p>
        <h1>{modo === 'crear' ? 'Crear mi clave' : 'Entrar'}</h1>

        {modo === 'entrar' && hayHuella() && (
          <>
            <button type="button" className="huella" onClick={entrarConHuella} disabled={cargando}>
              <span aria-hidden="true">☝️</span> Entrar con huella
            </button>
            <p className="login-o">o con tu usuario y clave</p>
          </>
        )}

        <label>Usuario
          <input value={usuario} onChange={(e) => setUsuario(e.target.value)} autoCapitalize="none" autoCorrect="off"
            autoComplete="username" placeholder="vicente o laurencia" required />
        </label>
        <label>Clave
          <input type="password" value={clave} onChange={(e) => setClave(e.target.value)}
            autoComplete={modo === 'crear' ? 'new-password' : 'current-password'} required minLength={modo === 'crear' ? 6 : undefined} />
        </label>
        {modo === 'crear' && (
          <label>Repite la clave
            <input type="password" value={clave2} onChange={(e) => setClave2(e.target.value)} autoComplete="new-password" required />
          </label>
        )}

        {error && <p className="login-error">{error}</p>}
        {esperando && <p className="login-nota">Despertando la app, puede tardar hasta un minuto…</p>}

        <button type="submit" disabled={cargando}>{cargando ? 'Un momento…' : modo === 'crear' ? 'Crear clave y entrar' : 'Entrar'}</button>
        <button type="button" className="sec chico" onClick={() => { setModo(modo === 'crear' ? 'entrar' : 'crear'); setError(''); }}>
          {modo === 'crear' ? 'Ya tengo clave' : 'Primera vez: crear mi clave'}
        </button>
      </form>
    </div>
  );
}
