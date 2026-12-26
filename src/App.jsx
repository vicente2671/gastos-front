import { useEffect, useState } from 'react';
import { Cell, Tooltip, ResponsiveContainer, BarChart, Bar, XAxis, YAxis, CartesianGrid, LabelList } from 'recharts';
import './App.css';
import { API, OPC, k, hayHuella } from './sesion.js';
import { activarHuella } from './huella.js';

const COLORES = ['#6366f1', '#22c55e', '#f59e0b', '#ef4444', '#06b6d4', '#a855f7', '#ec4899', '#84cc16'];
const clp = (n) => Number(n).toLocaleString('es-CL', { maximumFractionDigits: 0 }) + ' CLP';
const hoy = () => new Date().toLocaleDateString('en-CA');
// Lee la fecha (AAAA-MM-DD) como día local, para que no salga un día antes
const fechaLocal = (f) => {
  const [a, m, d] = String(f).slice(0, 10).split('-').map(Number);
  return new Date(a, m - 1, d);
};
const MESES = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];
// Gastos hormiga: cada gasto de menos de este monto (en CLP). Cámbialo aquí si quieres otro límite.
const HORMIGA_LIMITE = 5000;
const POR_PAGINA = 12;
// La API (plan gratis de Render) se duerme: reintenta cada 5 s hasta 90 s mientras despierta
const REINTENTO_MS = 5000;
const ESPERA_MAX_MS = 90000;
const pausa = (ms) => new Promise((r) => setTimeout(r, ms));
async function pedirJSON(url) {
  const signal = typeof AbortSignal !== 'undefined' && AbortSignal.timeout ? AbortSignal.timeout(20000) : undefined;
  const res = await fetch(url, { ...OPC, signal });
  if (res.status === 401) throw Object.assign(new Error('No autorizado'), { clave: true });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

// Ojito que se abre mientras la API despierta
function Ojo({ chico }) {
  return (
    <svg className={`ojo ${chico ? 'ojo-chico' : ''}`} viewBox="0 0 120 70" aria-hidden="true">
      <g className="ojo-pestanas" stroke="#a5b4fc" strokeWidth="4" strokeLinecap="round">
        <line x1="30" y1="14" x2="22" y2="4" /><line x1="60" y1="8" x2="60" y2="-2" /><line x1="90" y1="14" x2="98" y2="4" />
      </g>
      <g className="ojo-abre">
        <path d="M6 40 Q60 -4 114 40 Q60 84 6 40 Z" fill="#e2e8f0" />
        <circle cx="60" cy="40" r="18" fill="#6366f1" />
        <circle cx="60" cy="40" r="8" fill="#0f172a" />
        <circle cx="66" cy="34" r="4" fill="#fff" />
      </g>
      <path d="M6 40 Q60 -4 114 40" fill="none" stroke="#a5b4fc" strokeWidth="4" strokeLinecap="round" />
    </svg>
  );
}
// Color de cada barra del gráfico mensual según cuánto del sueldo (más extras) gastaste ese mes
const SEMAFORO = [
  { hasta: 50, color: '#22c55e', nombre: 'Menos de la mitad' },
  { hasta: 75, color: '#eab308', nombre: '50 a 75%' },
  { hasta: 90, color: '#f97316', nombre: '75 a 90%' },
  { hasta: Infinity, color: '#ef4444', nombre: '90% o más' },
];
const colorSemaforo = (pct) => (pct == null ? '#64748b' : SEMAFORO.find((c) => pct < c.hasta).color);
// Quita la hora "(hh:mm)" del final para juntar gastos iguales
const limpiar = (t) => String(t || '').replace(/\s*\(\d{1,2}:\d{2}\)\s*$/, '').trim();
// Saca la hora "(hh:mm)" de la descripción, si viene
const horaDe = (t) => (String(t || '').match(/\((\d{1,2}:\d{2})\)\s*$/) || [])[1] || '';
const fechaCorta = (f) => fechaLocal(f).toLocaleDateString('es-CL', { day: 'numeric', month: 'short' });

export default function App({ sesion, alSalir, ofrecerHuella }) {
  const NOMBRE = sesion.nombre;
  const marcaHuella = `huella:${sesion.usuario}`;
  const [huellaLista, setHuellaLista] = useState(() => localStorage.getItem(marcaHuella) === 'si');
  const [verOferta, setVerOferta] = useState(ofrecerHuella && hayHuella() && localStorage.getItem(marcaHuella) !== 'si');
  const [avisoHuella, setAvisoHuella] = useState('');
  const [macro, setMacro] = useState(null);
  const [copiado, setCopiado] = useState('');
  const [categorias, setCategorias] = useState([]);
  const [gastos, setGastos] = useState([]);
  const [form, setForm] = useState({ monto: '', fecha: hoy(), descripcion: '', categoria_id: '' });
  const [editando, setEditando] = useState(null);
  const [montoEditado, setMontoEditado] = useState('');
  const [error, setError] = useState('');
  const [despertando, setDespertando] = useState(false);
  const [presupuesto, setPresupuesto] = useState(() => Number(localStorage.getItem(k('presupuesto'))) || 0);
  // Períodos: cada vez que guardas el sueldo con "mi mes empieza hoy", parte un período nuevo desde ese día
  const [periodos, setPeriodos] = useState(() => {
    try { return JSON.parse(localStorage.getItem(k('periodos'))) || []; } catch { return []; }
  });
  // 'nuevo' = sueldo nuevo (parte el mes hoy), 'corregir' = solo arreglar el monto
  const [modoPres, setModoPres] = useState('nuevo');
  // Ingresos extra (anticipo, bonos...): se suman al sueldo del período actual y se vacían al empezar un período nuevo
  const [ingresos, setIngresos] = useState(() => {
    try { return JSON.parse(localStorage.getItem(k('ingresos'))) || []; } catch { return []; }
  });
  const [editandoIng, setEditandoIng] = useState(false);
  const [ingTexto, setIngTexto] = useState({ nombre: '', monto: '' });
  const [editandoPres, setEditandoPres] = useState(false);
  const [presTexto, setPresTexto] = useState('');
  const [mostrar, setMostrar] = useState(POR_PAGINA);
  const [modal, setModal] = useState(null);

  async function cargar() {
    const inicio = Date.now();
    // Si tarda más de 1,5 s, muestra el ojito: lo más probable es que la API esté despertando
    const aviso = setTimeout(() => setDespertando(true), 1500);
    for (;;) {
      try {
        const [c, g] = await Promise.all([pedirJSON(`${API}/categorias`), pedirJSON(`${API}/gastos`)]);
        clearTimeout(aviso);
        setCategorias(c);
        setGastos(g);
        setError('');
        setDespertando(false);
        return;
      } catch (e) {
        if (e.clave) {
          clearTimeout(aviso);
          setDespertando(false);
          // La sesión venció o no es válida: vuelve al login
          alSalir();
          return;
        }
        if (Date.now() - inicio > ESPERA_MAX_MS) {
          clearTimeout(aviso);
          setDespertando(false);
          setError('La API no despertó después de 90 segundos.');
          return;
        }
        setDespertando(true);
        await pausa(REINTENTO_MS);
      }
    }
  }

  useEffect(() => {
    cargar();
  }, []);

  // Con la ventana de compras abierta: Escape la cierra y la página de atrás no se mueve
  useEffect(() => {
    if (!modal) return;
    const cerrar = (e) => { if (e.key === 'Escape') setModal(null); };
    document.addEventListener('keydown', cerrar);
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', cerrar);
      document.body.style.overflow = '';
    };
  }, [modal]);

  async function agregar(e) {
    e.preventDefault();
    if (!form.monto || !form.categoria_id) return setError('Pon un monto y una categoría.');
    const res = await fetch(`${API}/gastos`, {
      method: 'POST',
      headers: { ...OPC.headers, 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...form, monto: Number(form.monto), categoria_id: Number(form.categoria_id) }),
    });
    if (!res.ok) return setError((await res.json()).error);
    setForm({ monto: '', fecha: hoy(), descripcion: '', categoria_id: '' });
    cargar();
  }

  async function borrar(id) {
    if (!window.confirm('¿Borrar este gasto?')) return;
    await fetch(`${API}/gastos/${id}`, { method: 'DELETE', headers: OPC.headers });
    cargar();
  }

  async function guardarMonto(id) {
    await fetch(`${API}/gastos/${id}`, {
      method: 'PUT',
      headers: { ...OPC.headers, 'Content-Type': 'application/json' },
      body: JSON.stringify({ monto: Number(montoEditado) }),
    });
    setEditando(null);
    cargar();
  }

  // El período actual parte el día que guardaste el sueldo; si nunca lo hiciste, el día 1 del mes
  const ahora = new Date();
  const diaTexto = (d) => d.toLocaleDateString('en-CA');
  const inicioMesCalendario = diaTexto(new Date(ahora.getFullYear(), ahora.getMonth(), 1));
  const ultimoPeriodo = periodos[periodos.length - 1];
  const inicioActual = ultimoPeriodo ? ultimoPeriodo.inicio : inicioMesCalendario;
  const diaDe = (g) => String(g.fecha).slice(0, 10);
  const delMes = gastos.filter((g) => diaDe(g) >= inicioActual);

  // Total por categoría del período actual
  const resumen = Object.values(
    delMes.reduce((acc, g) => {
      const cat = categorias.find((c) => c.nombre === g.categoria);
      acc[g.categoria] = acc[g.categoria] || { nombre: g.categoria, es_fijo: !!cat?.es_fijo, total: 0 };
      acc[g.categoria].total += Number(g.monto);
      return acc;
    }, {})
  );
  const total = resumen.reduce((s, r) => s + r.total, 0);
  const fijos = resumen.filter((r) => r.es_fijo).reduce((s, r) => s + r.total, 0);
  const extra = ingresos.reduce((s, i) => s + Number(i.monto), 0);
  const presupuestoTotal = presupuesto + extra;
  const disponible = presupuestoTotal - total;
  const porcentaje = presupuestoTotal > 0 ? Math.min(100, Math.round((total / presupuestoTotal) * 100)) : 0;

  // Gasto por mes de los últimos 12 meses, calculado con todos los gastos
  const porMes = Array.from({ length: 12 }, (_, i) => {
    const d = new Date(ahora.getFullYear(), ahora.getMonth() - 11 + i, 1);
    const fin = new Date(d.getFullYear(), d.getMonth() + 1, 0).toLocaleDateString('en-CA');
    return { clave: `${d.getFullYear()}-${d.getMonth()}`, mes: `${MESES[d.getMonth()]} ${String(d.getFullYear()).slice(2)}`, total: 0, fin };
  });
  gastos.forEach((g) => {
    const f = fechaLocal(g.fecha);
    const fila = porMes.find((m) => m.clave === `${f.getFullYear()}-${f.getMonth()}`);
    if (fila) fila.total += Number(g.monto);
  });
  // % del presupuesto de cada mes: el sueldo y extras del período que estaba vigente al cierre de ese mes
  const claveHoy = `${ahora.getFullYear()}-${ahora.getMonth()}`;
  porMes.forEach((m) => {
    const vigente = [...periodos].reverse().find((p) => p.inicio <= m.fin);
    let tope = 0;
    if (m.clave === claveHoy) tope = presupuestoTotal;
    else if (vigente) tope = Number(vigente.presupuesto || 0) + (vigente.ingresos || []).reduce((s, i) => s + Number(i.monto), 0);
    m.pct = tope > 0 && m.total > 0 ? Math.round((m.total / tope) * 100) : null;
  });
  const conGasto = porMes.filter((m) => m.total > 0);
  const mayor = conGasto.length ? conGasto.reduce((a, b) => (b.total > a.total ? b : a)) : null;
  const menor = conGasto.length ? conGasto.reduce((a, b) => (b.total < a.total ? b : a)) : null;

  // Color fijo por categoría, para que cada una tenga el mismo color en todo el dashboard
  const colorDe = (nombre) => {
    const i = categorias.findIndex((c) => c.nombre === nombre);
    return COLORES[(i >= 0 ? i : resumen.findIndex((r) => r.nombre === nombre)) % COLORES.length] || COLORES[0];
  };
  const ordenado = [...resumen].sort((a, b) => b.total - a.total);

  // Gastos hormiga del período actual
  const hormigas = delMes.filter((g) => Number(g.monto) < HORMIGA_LIMITE);
  const totalHormiga = hormigas.reduce((s, g) => s + Number(g.monto), 0);
  const totalDelMes = delMes.reduce((s, g) => s + Number(g.monto), 0);
  const pctHormiga = totalDelMes > 0 ? Math.round((totalHormiga / totalDelMes) * 100) : 0;
  const gruposHormiga = Object.values(
    hormigas.reduce((acc, g) => {
      const nombre = limpiar(g.descripcion) || g.categoria;
      acc[nombre] = acc[nombre] || { nombre, veces: 0, total: 0 };
      acc[nombre].veces += 1;
      acc[nombre].total += Number(g.monto);
      return acc;
    }, {})
  ).sort((a, b) => b.total - a.total).slice(0, 5);

  // Últimos gastos agrupados por lugar: una tarjeta por lugar, con el total y las veces que compraste ahí
  const grupos = Object.values(
    delMes.reduce((acc, g) => {
      const nombre = limpiar(g.descripcion) || g.categoria;
      const clave = nombre.toLowerCase();
      acc[clave] = acc[clave] || { clave, nombre, categoria: g.categoria, items: [], total: 0 };
      acc[clave].items.push(g);
      acc[clave].total += Number(g.monto);
      return acc;
    }, {})
  ).map((gr) => {
    gr.items.sort((a, b) => String(b.fecha).localeCompare(String(a.fecha)) || (horaDe(b.descripcion)).localeCompare(horaDe(a.descripcion)) || b.id - a.id);
    gr.ultima = gr.items[0];
    return gr;
  }).sort((a, b) => String(b.ultima.fecha).localeCompare(String(a.ultima.fecha)) || b.ultima.id - a.ultima.id);
  const grupoModal = grupos.find((gr) => gr.clave === modal);
  // Lo anterior queda como un total: cada período pasado con sus fechas, y antes del primero, por mes
  const sumar = (lista) => lista.reduce((s, g) => s + Number(g.monto), 0);
  const unDiaAntes = (dia) => { const d = fechaLocal(dia); d.setDate(d.getDate() - 1); return diaTexto(d); };
  const periodosPasados = periodos.slice(0, -1).map((p, i) => {
    const fin = unDiaAntes(periodos[i + 1].inicio);
    return {
      clave: p.inicio,
      mes: `${fechaCorta(p.inicio)} al ${fechaCorta(fin)}`,
      total: sumar(gastos.filter((g) => diaDe(g) >= p.inicio && diaDe(g) <= fin)),
    };
  }).reverse();
  const corte = periodos.length ? periodos[0].inicio : inicioActual;
  const mesesViejos = Object.values(
    gastos.filter((g) => diaDe(g) < corte).reduce((acc, g) => {
      const f = fechaLocal(g.fecha);
      const clave = `${f.getFullYear()}-${String(f.getMonth() + 1).padStart(2, '0')}`;
      acc[clave] = acc[clave] || { clave, mes: `${MESES[f.getMonth()]} ${String(f.getFullYear()).slice(2)}`, total: 0 };
      acc[clave].total += Number(g.monto);
      return acc;
    }, {})
  ).sort((a, b) => b.clave.localeCompare(a.clave));
  const mesesAnteriores = [...periodosPasados, ...mesesViejos].filter((m) => m.total > 0);

  // Botones para editar o borrar un gasto
  const accionesDe = (g) => (editando === g.id ? (
    <div className="acciones">
      <input type="number" value={montoEditado} onChange={(e) => setMontoEditado(e.target.value)} />
      <button className="chico" onClick={() => guardarMonto(g.id)}>Guardar</button>
      <button className="sec chico" onClick={() => setEditando(null)}>Cancelar</button>
    </div>
  ) : (
    <div className="acciones">
      <button className="sec chico" onClick={() => { setEditando(g.id); setMontoEditado(g.monto); }}>Editar</button>
      <button className="borrar chico" onClick={() => borrar(g.id)}>Borrar</button>
    </div>
  ));

  function guardarIngresos(lista, pers = periodos) {
    setIngresos(lista);
    localStorage.setItem(k('ingresos'), JSON.stringify(lista));
    if (pers.length) {
      const nuevos = [...pers.slice(0, -1), { ...pers[pers.length - 1], ingresos: lista }];
      setPeriodos(nuevos);
      localStorage.setItem(k('periodos'), JSON.stringify(nuevos));
    }
  }

  function agregarIngreso() {
    const monto = Number(ingTexto.monto) || 0;
    if (monto > 0) guardarIngresos([...ingresos, { id: Date.now(), nombre: ingTexto.nombre.trim() || 'Extra', monto }]);
    setIngTexto({ nombre: '', monto: '' });
    setEditandoIng(false);
  }

  function abrirPresupuesto(modo) {
    setModoPres(modo);
    setPresTexto(modo === 'corregir' ? presupuesto || '' : '');
    setEditandoPres(true);
  }

  function guardarPresupuesto() {
    const n = Number(presTexto) || 0;
    setPresupuesto(n);
    localStorage.setItem(k('presupuesto'), n);
    let nuevos = periodos;
    if (modoPres === 'nuevo') {
      nuevos = [...periodos.filter((p) => p.inicio !== hoy()), { inicio: hoy(), presupuesto: n, ingresos: [] }];
      guardarIngresos([], nuevos);
    } else if (ultimoPeriodo) {
      nuevos = [...periodos.slice(0, -1), { ...ultimoPeriodo, presupuesto: n }];
    }
    setPeriodos(nuevos);
    localStorage.setItem(k('periodos'), JSON.stringify(nuevos));
    setEditandoPres(false);
  }

  async function encenderHuella() {
    setAvisoHuella('');
    try {
      await activarHuella();
      localStorage.setItem(marcaHuella, 'si');
      setHuellaLista(true);
      setVerOferta(false);
      setAvisoHuella('Listo, la próxima vez entra con tu huella.');
    } catch (e) {
      setAvisoHuella(e?.name === 'NotAllowedError' ? 'Se canceló. Puedes activarla cuando quieras.' : e.message);
    }
  }

  async function abrirMacro() {
    const res = await fetch(`${API}/yo`, OPC);
    if (res.ok) setMacro(await res.json());
  }

  async function copiar(texto, que) {
    try { await navigator.clipboard.writeText(texto); setCopiado(que); } catch { setCopiado(''); }
  }

  return (
    <div className="app">
      <div className="cuenta">
        <span className="cuenta-nombre">👤 {NOMBRE.split(' ')[0]}</span>
        {hayHuella() && !huellaLista && !verOferta && (
          <button className="sec chico" onClick={encenderHuella}>☝️ Activar huella</button>
        )}
        <button className="sec chico" onClick={abrirMacro}>📲 Conectar MacroDroid</button>
        <button className="salir chico" onClick={alSalir}>Cerrar sesión</button>
      </div>

      <header className="top aparece">
        <div>
          <p className="saludo">
            Mis gastos · {ultimoPeriodo ? `desde el ${fechaCorta(inicioActual)}` : new Date().toLocaleDateString('es-CL', { month: 'long', year: 'numeric' })}
          </p>
          <h1>{NOMBRE}</h1>
        </div>
        <div className="kpis">
          <div className="kpi aparece" style={{ '--i': 1 }}><span>Total del mes</span><strong>{clp(total)}</strong></div>
          <div className="kpi aparece" style={{ '--i': 2 }}><span>Fijos</span><strong>{clp(fijos)}</strong></div>
          <div className="kpi aparece" style={{ '--i': 3 }}><span>Variables</span><strong>{clp(total - fijos)}</strong></div>
        </div>
      </header>

      {verOferta && (
        <section className="card oferta-huella aparece">
          <div>
            <strong>¿Entrar con tu huella la próxima vez?</strong>
            <span>Así no tienes que escribir la clave en este celular.</span>
          </div>
          <div className="acciones">
            <button className="chico" onClick={encenderHuella}>Activar huella</button>
            <button className="sec chico" onClick={() => setVerOferta(false)}>Ahora no</button>
          </div>
        </section>
      )}
      {avisoHuella && <p className="login-nota">{avisoHuella}</p>}

      {macro && (
        <div className="fondo-modal" onClick={() => { setMacro(null); setCopiado(''); }}>
          <div className="modal" style={{ '--color': '#22c55e' }} role="dialog" aria-modal="true" aria-label="Conectar MacroDroid"
            onClick={(e) => e.stopPropagation()}>
            <div className="modal-cabeza">
              <h2 style={{ flex: 1 }}>Conectar MacroDroid</h2>
              <button className="sec chico" onClick={() => { setMacro(null); setCopiado(''); }} aria-label="Cerrar">✕</button>
            </div>
            <p className="macro-texto">En la acción “Petición HTTP” de MacroDroid usa esta dirección. Ya trae tu clave personal, no la compartas.</p>
            <code className="macro-url">{`${API}/macro?clave=${macro.clave_macro}`}</code>
            <button onClick={() => copiar(`${API}/macro?clave=${macro.clave_macro}`, 'url')}>
              {copiado === 'url' ? 'Copiada ✓' : 'Copiar dirección'}
            </button>
            <p className="macro-texto">Las compras que lleguen por ahí quedan como gastos de {macro.nombre.split(' ')[0]}.</p>
          </div>
        </div>
      )}

      <section className="card presupuesto aparece" style={{ '--i': 2 }}>
        <div className="pres-fila">
          <div>
            <span className="etiqueta">Sueldo del mes</span>
            {editandoPres ? (
              <>
                <div className="acciones">
                  <input type="number" value={presTexto} onChange={(e) => setPresTexto(e.target.value)} placeholder="Ej: 400000" />
                  <button onClick={guardarPresupuesto}>Guardar</button>
                  <button className="sec" onClick={() => setEditandoPres(false)}>Cancelar</button>
                </div>
                <p className="sub-chico">
                  {modoPres === 'nuevo' ? 'Tu mes parte hoy, desde cero.' : 'Solo cambia el monto; tu mes sigue igual.'}
                </p>
              </>
            ) : (
              <strong className="pres-monto">
                {presupuesto > 0 ? clp(presupuesto) : 'Sin definir'}
                {presupuesto > 0 && (
                  <button className="sec chico lapiz" onClick={() => abrirPresupuesto('corregir')} aria-label="Corregir monto" title="Corregir monto">✏️</button>
                )}
                <button className="sec chico" onClick={() => abrirPresupuesto('nuevo')}>
                  {presupuesto > 0 ? 'Nuevo sueldo' : 'Definir'}
                </button>
              </strong>
            )}
          </div>
          {presupuesto > 0 && (
            <div className="pres-resto">
              <span className="etiqueta">{disponible >= 0 ? 'Te queda' : 'Te pasaste por'}</span>
              <strong className={disponible >= 0 ? 'ok' : 'mal'}>{clp(Math.abs(disponible))}</strong>
            </div>
          )}
        </div>
        {presupuesto > 0 && (
          <>
            <div className="ingresos">
              <ul>
                <li><span>Sueldo</span><strong>{clp(presupuesto)}</strong></li>
                {ingresos.map((i) => (
                  <li key={i.id} className="aparece">
                    <span>{i.nombre}</span>
                    <strong>+ {clp(i.monto)}</strong>
                    <button className="borrar chico" onClick={() => guardarIngresos(ingresos.filter((x) => x.id !== i.id))}>Quitar</button>
                  </li>
                ))}
                {ingresos.length > 0 && <li className="ing-total"><span>Total para el mes</span><strong>{clp(presupuestoTotal)}</strong></li>}
              </ul>
              {editandoIng ? (
                <div className="acciones ing-form">
                  <div className="sugerencias">
                    {['Anticipo', 'Bono', 'Aguinaldo', 'Escolaridad'].map((t) => (
                      <button key={t} type="button" className={`sugerencia ${ingTexto.nombre === t ? 'activa' : ''}`}
                        onClick={() => setIngTexto({ ...ingTexto, nombre: t })}>{t}</button>
                    ))}
                  </div>
                  <input placeholder="Ej: Anticipo, bono, aguinaldo" value={ingTexto.nombre} autoFocus
                    onChange={(e) => setIngTexto({ ...ingTexto, nombre: e.target.value })} />
                  <input type="number" placeholder="Monto" value={ingTexto.monto}
                    onChange={(e) => setIngTexto({ ...ingTexto, monto: e.target.value })} />
                  <button onClick={agregarIngreso}>Sumar</button>
                  <button className="sec" onClick={() => setEditandoIng(false)}>Cancelar</button>
                </div>
              ) : (
                <button className="sec chico" onClick={() => setEditandoIng(true)}>+ Agregar extra o anticipo</button>
              )}
            </div>
            <div className="barra"><div className={`relleno ${porcentaje >= 90 ? 'alerta' : ''}`} style={{ width: `${porcentaje}%` }} /></div>
            <p className="sub-chico">
              Llevas el {porcentaje}% de tu presupuesto {ultimoPeriodo ? `desde el ${fechaCorta(inicioActual)}` : 'de este mes'}.
            </p>
          </>
        )}
      </section>

      {error && (
        <div className="error aparece">
          <span>{error}</span>
          <button className="chico" onClick={() => { setError(''); cargar(); }}>Reintentar</button>
        </div>
      )}

      {despertando && (gastos.length === 0 ? (
        <div className="despertando" role="status">
          <Ojo />
          <strong>Despertando...</strong>
          <span>La app estaba dormida. Tarda unos segundos en abrir los ojos.</span>
        </div>
      ) : (
        <div className="despertando-mini" role="status"><Ojo chico /> Despertando...</div>
      ))}

      <main className="grid">
        <section className="card aparece" style={{ '--i': 3 }}>
          <h2>En qué gastas más</h2>
          {resumen.length === 0 ? (
            <p className="vacio">Aún no hay gastos este mes.</p>
          ) : (
            <>
              <ul className="cats">
                {ordenado.map((r, i) => {
                  const pct = total > 0 ? Math.round((r.total / total) * 100) : 0;
                  return (
                    <li key={r.nombre} className="aparece" style={{ '--i': i + 4 }}>
                      <div className="cat-fila">
                        <span><span className="punto" style={{ background: colorDe(r.nombre) }} />{r.nombre}{r.es_fijo ? ' · fijo' : ''}</span>
                        <strong>{clp(r.total)}</strong>
                      </div>
                      <div className="barra fina">
                        <div className="relleno" style={{ width: `${pct}%`, background: colorDe(r.nombre) }} />
                      </div>
                      <span className="pct">{pct}% del mes</span>
                    </li>
                  );
                })}
              </ul>
            </>
          )}
        </section>

        <section className="card hormiga aparece" style={{ '--i': 4 }}>
          <h2>🐜 Gastos hormiga</h2>
          <p className="sub-chico sin-margen">Compras de menos de {clp(HORMIGA_LIMITE)} este mes.</p>
          <div className="hormiga-kpis">
            <div><span className="etiqueta">Suman</span><strong>{clp(totalHormiga)}</strong></div>
            <div><span className="etiqueta">Veces</span><strong>{hormigas.length}</strong></div>
            <div><span className="etiqueta">Del mes</span><strong>{pctHormiga}%</strong></div>
          </div>
          <div className="barra fina"><div className="relleno ambar" style={{ width: `${pctHormiga}%` }} /></div>
          {gruposHormiga.length === 0 ? (
            <p className="vacio">Este mes no tienes gastos hormiga. 👏</p>
          ) : (
            <ul className="hormiga-lista">
              {gruposHormiga.map((h, i) => (
                <li key={h.nombre} className="aparece" style={{ '--i': i + 5 }}>
                  <span className="hormiga-nombre">{h.nombre}</span>
                  <span className="hormiga-veces">{h.veces} {h.veces === 1 ? 'vez' : 'veces'}</span>
                  <strong>{clp(h.total)}</strong>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="card aparece" style={{ '--i': 5 }}>
          <h2>Nuevo gasto</h2>
          <form onSubmit={agregar} className="form">
            <input type="number" placeholder="Monto" value={form.monto}
              onChange={(e) => setForm({ ...form, monto: e.target.value })} />
            <select value={form.categoria_id} onChange={(e) => setForm({ ...form, categoria_id: e.target.value })}>
              <option value="">Categoría</option>
              {categorias.map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}
            </select>
            <input type="date" value={form.fecha} onChange={(e) => setForm({ ...form, fecha: e.target.value })} />
            <input placeholder="Descripción" value={form.descripcion}
              onChange={(e) => setForm({ ...form, descripcion: e.target.value })} />
            <button type="submit">Agregar</button>
          </form>
        </section>

        <section className="card ancho aparece" style={{ '--i': 6 }}>
          <h2>Gasto por mes (últimos 12 meses)</h2>
          {conGasto.length === 0 ? (
            <p className="vacio">Aún no hay gastos para comparar meses.</p>
          ) : (
            <>
              <ResponsiveContainer width="100%" height={260}>
                <BarChart data={porMes}>
                  <defs>
                    <linearGradient id="barraMes" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#818cf8" />
                      <stop offset="100%" stopColor="#4f46e5" />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="#334155" vertical={false} />
                  <XAxis dataKey="mes" stroke="#94a3b8" fontSize={12} />
                  <YAxis stroke="#94a3b8" fontSize={12} tickFormatter={(v) => `${Math.round(v / 1000)}k`} />
                  <Tooltip formatter={(v, _n, item) => [item.payload.pct != null ? `${clp(v)} (${item.payload.pct}% del sueldo)` : clp(v), 'Gasto']} cursor={{ fill: 'rgba(99,102,241,.12)' }} contentStyle={{ background: '#0f172a', border: '1px solid #334155', borderRadius: 10 }} />
                  <Bar dataKey="total" radius={[8, 8, 0, 0]} animationDuration={900}>
                    {porMes.map((m) => (
                      <Cell key={m.clave} fill={m.pct == null ? 'url(#barraMes)' : colorSemaforo(m.pct)} />
                    ))}
                    <LabelList dataKey="pct" position="top" fill="#cbd5e1" fontSize={11} formatter={(v) => (v == null ? '' : `${v}%`)} />
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
              <p className="sub-chico">
                Mes con más gasto: <strong>{mayor.mes}</strong> ({clp(mayor.total)}). Mes con menos: <strong>{menor.mes}</strong> ({clp(menor.total)}).
              </p>
              <ul className="semaforo">
                {SEMAFORO.map((c) => (
                  <li key={c.color}><span className="punto" style={{ background: c.color }} />{c.nombre}</li>
                ))}
                <li><span className="punto" style={{ background: '#6366f1' }} />Sin sueldo guardado</li>
              </ul>
            </>
          )}
        </section>

        <section className="card ancho aparece" style={{ '--i': 7 }}>
          <h2>Gastos de este mes</h2>
          {grupos.length === 0 && <p className="vacio">Aún no hay gastos este mes.</p>}
          <ul className="tarjetas">
            {grupos.slice(0, mostrar).map((gr, i) => {
              const varias = gr.items.length > 1;
              const hora = horaDe(gr.ultima.descripcion);
              return (
                <li key={gr.clave} className={`gasto aparece ${gr.total / gr.items.length < HORMIGA_LIMITE ? 'es-hormiga' : ''}`}
                  style={{ '--i': i % POR_PAGINA, '--color': colorDe(gr.categoria) }}>
                  <div className="gasto-arriba">
                    <span className="icono">{String(gr.categoria || '?').charAt(0)}</span>
                    <div className="info">
                      <strong>{gr.nombre}</strong>
                      <span>
                        {varias ? `${gr.items.length} compras · última ${fechaCorta(gr.ultima.fecha)}` : fechaCorta(gr.ultima.fecha)}
                        {hora && ` · ${hora}`}
                      </span>
                    </div>
                    <span className="monto">{clp(gr.total)}</span>
                  </div>
                  <div className="gasto-abajo">
                    <span className="chip">{gr.categoria}</span>
                    {varias ? (
                      <button className="sec chico" onClick={() => setModal(gr.clave)}>Ver {gr.items.length} compras</button>
                    ) : accionesDe(gr.ultima)}
                  </div>
                </li>
              );
            })}
          </ul>
          {grupos.length > mostrar && (
            <button className="sec ver-mas" onClick={() => setMostrar(mostrar + POR_PAGINA)}>
              Ver más ({grupos.length - mostrar} restantes)
            </button>
          )}
          {mesesAnteriores.length > 0 && (
            <div className="anteriores">
              <span className="etiqueta">{periodos.length > 1 ? 'Períodos anteriores' : 'Meses anteriores'}</span>
              <ul>
                {mesesAnteriores.map((m) => (
                  <li key={m.clave}><span>{m.mes}</span><strong>{clp(m.total)}</strong></li>
                ))}
              </ul>
            </div>
          )}
        </section>
      </main>

      {grupoModal && (
        <div className="fondo-modal" onClick={() => setModal(null)}>
          <div className="modal" role="dialog" aria-modal="true" aria-label={grupoModal.nombre}
            style={{ '--color': colorDe(grupoModal.categoria) }} onClick={(e) => e.stopPropagation()}>
            <div className="modal-cabeza">
              <div className="info">
                <strong>{grupoModal.nombre}</strong>
                <span>{grupoModal.items.length} compras este mes · {clp(grupoModal.total)}</span>
              </div>
              <button className="sec chico" onClick={() => setModal(null)} aria-label="Cerrar">✕</button>
            </div>
            <ul className="compras">
              {grupoModal.items.map((g) => (
                <li key={g.id} className="compra">
                  <div className="compra-dato">
                    <span>{fechaCorta(g.fecha)}{horaDe(g.descripcion) && ` · ${horaDe(g.descripcion)}`}</span>
                    <strong>{clp(g.monto)}</strong>
                  </div>
                  {accionesDe(g)}
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}
    </div>
  );
}
