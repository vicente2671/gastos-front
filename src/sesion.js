// Sesión del login: el token se guarda en este dispositivo y va en cada pedido a la API
export const API = 'https://gastos-api-nzqe.onrender.com';
export const OPC = { headers: {} };
let actual = null;

export function usarSesion(s) {
  actual = s;
  OPC.headers = s ? { Authorization: `Bearer ${s.token}` } : {};
  if (s) localStorage.setItem('sesion', JSON.stringify(s));
  else localStorage.removeItem('sesion');
}

export function sesionGuardada() {
  try {
    const s = JSON.parse(localStorage.getItem('sesion'));
    if (s?.token) usarSesion(s);
    return actual;
  } catch {
    return null;
  }
}

export const sesionActual = () => actual;

// Lo que se guarda en el dispositivo (sueldo, extras) va separado por persona.
// Vicente conserva sus nombres de siempre para no perder lo que ya tenía.
export const k = (clave) => (!actual || actual.usuario === 'vicente' ? clave : `${actual.usuario}:${clave}`);

// La API (plan gratis de Render) se duerme: reintenta mientras despierta
const pausa = (ms) => new Promise((r) => setTimeout(r, ms));
export async function pedirAPI(ruta, { metodo = 'POST', cuerpo, conSesion = false, alEsperar } = {}) {
  const inicio = Date.now();
  const aviso = alEsperar ? setTimeout(() => alEsperar(true), 1500) : null;
  try {
    for (;;) {
      let res;
      try {
        res = await fetch(`${API}${ruta}`, {
          method: metodo,
          headers: { 'Content-Type': 'application/json', ...(conSesion ? OPC.headers : {}) },
          body: cuerpo ? JSON.stringify(cuerpo) : undefined,
        });
      } catch {
        res = null;
      }
      if (res && res.status < 500) {
        const datos = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(datos.error || `Error ${res.status}`);
        return datos;
      }
      if (Date.now() - inicio > 90000) throw new Error('La app no despertó después de 90 segundos. Intenta de nuevo.');
      alEsperar?.(true);
      await pausa(4000);
    }
  } finally {
    clearTimeout(aviso);
    alEsperar?.(false);
  }
}

export const hayHuella = () =>
  typeof window !== 'undefined' && !!window.PublicKeyCredential && typeof navigator.credentials?.create === 'function';
