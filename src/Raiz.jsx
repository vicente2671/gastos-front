import { useState } from 'react'
import App from './App.jsx'
import Login from './Login.jsx'
import { sesionGuardada, usarSesion } from './sesion.js'

export default function Raiz() {
  const [sesion, setSesion] = useState(() => sesionGuardada());
  const [conClave, setConClave] = useState(false);
  if (!sesion) {
    return <Login alEntrar={(s, { conClave }) => { setConClave(conClave); setSesion(s); }} />;
  }
  return (
    <App
      key={sesion.usuario}
      sesion={sesion}
      ofrecerHuella={conClave}
      alSalir={() => { usarSesion(null); setSesion(null); }}
    />
  );
}

