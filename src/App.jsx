import { useEffect, useState } from 'react';
import { PieChart, Pie, Cell, Tooltip, ResponsiveContainer, BarChart, Bar, XAxis, YAxis, CartesianGrid } from 'recharts';
import './App.css';

const API = 'https://gastos-api-nzqe.onrender.com';
const OPC = { headers: { 'x-api-key': import.meta.env.VITE_API_KEY } };
const COLORES = ['#6366f1', '#22c55e', '#f59e0b', '#ef4444', '#06b6d4', '#a855f7', '#ec4899', '#84cc16'];
const clp = (n) => Number(n).toLocaleString('es-CL', { maximumFractionDigits: 0 }) + ' CLP';
const hoy = () => new Date().toLocaleDateString('en-CA');
// Lee la fecha (AAAA-MM-DD) como día local, para que no salga un día antes
const fechaLocal = (f) => {
  const [a, m, d] = String(f).slice(0, 10).split('-').map(Number);
  return new Date(a, m - 1, d);
};
const NOMBRE = 'Vicente Antonio Pizarro Meléndez';
const MESES = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];

export default function App() {
  const [categorias, setCategorias] = useState([]);
  const [gastos, setGastos] = useState([]);
  const [resumen, setResumen] = useState([]);
  const [form, setForm] = useState({ monto: '', fecha: hoy(), descripcion: '', categoria_id: '' });
  const [editando, setEditando] = useState(null);
  const [montoEditado, setMontoEditado] = useState('');
  const [error, setError] = useState('');
  const [presupuesto, setPresupuesto] = useState(() => Number(localStorage.getItem('presupuesto')) || 0);
  const [editandoPres, setEditandoPres] = useState(false);
  const [presTexto, setPresTexto] = useState('');

  async function cargar() {
    try {
      const [c, g, r] = await Promise.all([
        fetch(`${API}/categorias`, OPC).then((res) => res.json()),
        fetch(`${API}/gastos`, OPC).then((res) => res.json()),
        fetch(`${API}/gastos/resumen`, OPC).then((res) => res.json()),
      ]);
      setCategorias(c);
      setGastos(g);
      setResumen(r);
      setError('');
    } catch {
      setError('No me pude conectar con la API. ¿Está corriendo en el puerto 3000?');
    }
  }

  useEffect(() => {
    cargar();
  }, []);

  async function agregar(e) {
    e.preventDefault();
    if (!form.monto || !form.categoria_id) return setError('Pon un monto y una categoría.');
    const res = await fetch(`${API}/gastos`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...form, monto: Number(form.monto), categoria_id: Number(form.categoria_id) }),
    });
    if (!res.ok) return setError((await res.json()).error);
    setForm({ monto: '', fecha: hoy(), descripcion: '', categoria_id: '' });
    cargar();
  }

  async function borrar(id) {
    if (!window.confirm('¿Borrar este gasto?')) return;
    await fetch(`${API}/gastos/${id}`, { method: 'DELETE' });
    cargar();
  }

  async function guardarMonto(id) {
    await fetch(`${API}/gastos/${id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ monto: Number(montoEditado) }),
    });
    setEditando(null);
    cargar();
  }

  const total = resumen.reduce((s, r) => s + r.total, 0);
  const fijos = resumen.filter((r) => r.es_fijo).reduce((s, r) => s + r.total, 0);
  const disponible = presupuesto - total;
  const porcentaje = presupuesto > 0 ? Math.min(100, Math.round((total / presupuesto) * 100)) : 0;

  // Gasto por mes de los últimos 12 meses, calculado con todos los gastos
  const ahora = new Date();
  const porMes = Array.from({ length: 12 }, (_, i) => {
    const d = new Date(ahora.getFullYear(), ahora.getMonth() - 11 + i, 1);
    return { clave: `${d.getFullYear()}-${d.getMonth()}`, mes: `${MESES[d.getMonth()]} ${String(d.getFullYear()).slice(2)}`, total: 0 };
  });
  gastos.forEach((g) => {
    const f = fechaLocal(g.fecha);
    const fila = porMes.find((m) => m.clave === `${f.getFullYear()}-${f.getMonth()}`);
    if (fila) fila.total += Number(g.monto);
  });
  const conGasto = porMes.filter((m) => m.total > 0);
  const mayor = conGasto.length ? conGasto.reduce((a, b) => (b.total > a.total ? b : a)) : null;
  const menor = conGasto.length ? conGasto.reduce((a, b) => (b.total < a.total ? b : a)) : null;

  function guardarPresupuesto() {
    const n = Number(presTexto) || 0;
    setPresupuesto(n);
    localStorage.setItem('presupuesto', n);
    setEditandoPres(false);
  }

  return (
    <div className="app">
      <header className="top">
        <div>
          <h1>{NOMBRE}</h1>
          <p className="saludo">Mis gastos · {new Date().toLocaleDateString('es-CL', { month: 'long', year: 'numeric' })}</p>
        </div>
        <div className="kpis">
          <div className="kpi"><span>Total del mes</span><strong>{clp(total)}</strong></div>
          <div className="kpi"><span>Fijos</span><strong>{clp(fijos)}</strong></div>
          <div className="kpi"><span>Variables</span><strong>{clp(total - fijos)}</strong></div>
        </div>
      </header>

      <section className="card presupuesto">
        <div className="pres-fila">
          <div>
            <span className="etiqueta">Presupuesto mensual</span>
            {editandoPres ? (
              <div className="acciones">
                <input type="number" value={presTexto} onChange={(e) => setPresTexto(e.target.value)} placeholder="Ej: 400000" />
                <button onClick={guardarPresupuesto}>Guardar</button>
                <button className="sec" onClick={() => setEditandoPres(false)}>Cancelar</button>
              </div>
            ) : (
              <strong className="pres-monto">
                {presupuesto > 0 ? clp(presupuesto) : 'Sin definir'}
                <button className="sec chico" onClick={() => { setPresTexto(presupuesto || ''); setEditandoPres(true); }}>
                  {presupuesto > 0 ? 'Cambiar' : 'Definir'}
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
            <div className="barra"><div className={`relleno ${porcentaje >= 90 ? 'alerta' : ''}`} style={{ width: `${porcentaje}%` }} /></div>
            <p className="sub-chico">Llevas el {porcentaje}% de tu presupuesto de este mes.</p>
          </>
        )}
      </section>

      {error && <div className="error">{error}</div>}

      <main className="grid">
        <section className="card">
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

        <section className="card">
          <h2>Este mes por categoría</h2>
          {resumen.length === 0 ? (
            <p className="vacio">Aún no hay gastos este mes.</p>
          ) : (
            <>
              <ResponsiveContainer width="100%" height={240}>
                <PieChart>
                  <Pie data={resumen} dataKey="total" nameKey="nombre" innerRadius={60} outerRadius={100} paddingAngle={3}>
                    {resumen.map((r, i) => <Cell key={r.nombre} fill={COLORES[i % COLORES.length]} />)}
                  </Pie>
                  <Tooltip formatter={(v) => clp(v)} />
                </PieChart>
              </ResponsiveContainer>
              <ul className="leyenda">
                {resumen.map((r, i) => (
                  <li key={r.nombre}>
                    <span className="punto" style={{ background: COLORES[i % COLORES.length] }} />
                    {r.nombre}
                    <strong>{clp(r.total)}</strong>
                  </li>
                ))}
              </ul>
            </>
          )}
        </section>

        <section className="card">
          <h2>Categorías del mes</h2>
          {resumen.length === 0 ? (
            <p className="vacio">Aún no hay gastos este mes.</p>
          ) : (
            <ul className="cats">
              {[...resumen].sort((a, b) => b.total - a.total).map((r) => {
                const i = resumen.indexOf(r);
                const pct = total > 0 ? Math.round((r.total / total) * 100) : 0;
                return (
                  <li key={r.nombre}>
                    <div className="cat-fila">
                      <span>{r.nombre}{r.es_fijo ? ' · fijo' : ''}</span>
                      <strong>{clp(r.total)}</strong>
                    </div>
                    <div className="barra fina">
                      <div className="relleno" style={{ width: `${pct}%`, background: COLORES[i % COLORES.length] }} />
                    </div>
                    <span className="pct">{pct}% del mes</span>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        <section className="card ancho">
          <h2>Gasto por mes (últimos 12 meses)</h2>
          {conGasto.length === 0 ? (
            <p className="vacio">Aún no hay gastos para comparar meses.</p>
          ) : (
            <>
              <ResponsiveContainer width="100%" height={260}>
                <BarChart data={porMes}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#334155" vertical={false} />
                  <XAxis dataKey="mes" stroke="#94a3b8" fontSize={12} />
                  <YAxis stroke="#94a3b8" fontSize={12} tickFormatter={(v) => `${Math.round(v / 1000)}k`} />
                  <Tooltip formatter={(v) => clp(v)} contentStyle={{ background: '#0f172a', border: '1px solid #334155' }} />
                  <Bar dataKey="total" radius={[6, 6, 0, 0]}>
                    {porMes.map((m) => (
                      <Cell key={m.clave} fill={presupuesto > 0 && m.total > presupuesto ? '#ef4444' : '#6366f1'} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
              <p className="sub-chico">
                Mes con más gasto: <strong>{mayor.mes}</strong> ({clp(mayor.total)}). Mes con menos: <strong>{menor.mes}</strong> ({clp(menor.total)}).
                {presupuesto > 0 && ' Las barras rojas son meses en que te pasaste del presupuesto.'}
              </p>
            </>
          )}
        </section>

        <section className="card ancho">
          <h2>Últimos gastos</h2>
          <ul className="lista">
            {gastos.map((g) => (
              <li key={g.id}>
                <div className="info">
                  <strong>{g.descripcion || g.categoria}</strong>
                  <span>{g.categoria} · {fechaLocal(g.fecha).toLocaleDateString('es-CL')}</span>
                </div>
                {editando === g.id ? (
                  <div className="acciones">
                    <input type="number" value={montoEditado} onChange={(e) => setMontoEditado(e.target.value)} />
                    <button onClick={() => guardarMonto(g.id)}>Guardar</button>
                    <button className="sec" onClick={() => setEditando(null)}>Cancelar</button>
                  </div>
                ) : (
                  <div className="acciones">
                    <span className="monto">{clp(g.monto)}</span>
                    <button className="sec" onClick={() => { setEditando(g.id); setMontoEditado(g.monto); }}>Editar</button>
                    <button className="borrar" onClick={() => borrar(g.id)}>Borrar</button>
                  </div>
                )}
              </li>
            ))}
          </ul>
        </section>
      </main>
    </div>
  );
}
