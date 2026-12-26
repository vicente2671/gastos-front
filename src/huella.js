import { startRegistration } from '@simplewebauthn/browser';
import { pedirAPI } from './sesion.js';

// Activa la huella de este celular para el usuario que ya entró
export async function activarHuella() {
  const { opciones, estado } = await pedirAPI('/llave/opciones-registro', { conSesion: true });
  const respuesta = await startRegistration({ optionsJSON: opciones });
  const nombre = /android/i.test(navigator.userAgent) ? 'Celular Android' : /iphone|ipad/i.test(navigator.userAgent) ? 'iPhone' : 'Este equipo';
  await pedirAPI('/llave/registrar', { conSesion: true, cuerpo: { respuesta, estado, nombre } });
}

