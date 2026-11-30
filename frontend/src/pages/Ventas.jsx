import { useState, useEffect } from 'react';
import axios from 'axios';
import { useAuth } from '../context/AuthContext';
import Layout from '../components/Layout';
import { bancoDesdeIban, ibanEspanolValido } from '../utils/bancos';
import { calcularEdad } from '../utils/edad';
import { normalizarCups, cupsEstado, provinciaDesdeCp, PEAJES_GAS, PEAJES_LUZ, peajeLuzDesdePotencia, peajeLuzCompatible } from '../utils/suministro';
import { normalizarDocumento, documentoValido, completarLetraControl, TIPOS_DOCUMENTO } from '../utils/documentos';

const CAMPOS_TITULAR = [
  'titular_nombres', 'titular_apellidos', 'titular_nacionalidad', 'titular_fecha_nacimiento', 'titular_edad',
  'titular_telefono_fijo', 'titular_telefono_movil', 'titular_correo', 'titular_banco', 'titular_iban'
];
// Datos editables de un titular como texto (null -> '', fecha -> AAAA-MM-DD)
const camposDe = (t) => {
  const campos = Object.fromEntries(CAMPOS_TITULAR.map(k =>
    [k, k === 'titular_fecha_nacimiento' ? String(t?.[k] ?? '').slice(0, 10) : String(t?.[k] ?? '')]));
  // La edad siempre sale de la fecha de nacimiento
  if (campos.titular_fecha_nacimiento) campos.titular_edad = calcularEdad(campos.titular_fecha_nacimiento);
  return campos;
};
const TITULAR_VACIO = {
  titular_tipo_documento: 'NIF', titular_dni: '', titular_nombres: '', titular_apellidos: '', titular_nacionalidad: '',
  titular_fecha_nacimiento: '', titular_edad: '', titular_telefono_fijo: '',
  titular_telefono_movil: '', titular_correo: '', titular_banco: '', titular_iban: ''
};
const SERVICIOS = ['LUZ', 'GAS', 'LUZ Y GAS'];

const fechaCorta = (iso) => String(iso).split('-').reverse().join('/');

// Aviso bajo un CUPS que ya está cargado en otra venta
function AvisoCups({ venta }) {
  if (!venta) return null;
  return (
    <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-2 py-1 mt-1">
      {venta.libre_desde
        ? <>⛔ Este CUPS está en periodo de clawback ({venta.campana}, {venta.clawback_dias} días) por la venta VT-{venta.venta_id}. Podrá cargarse de nuevo desde el {fechaCorta(venta.libre_desde)}.</>
        : <>⛔ Este CUPS ya está cargado en la venta VT-{venta.venta_id} ({venta.revision === 'PENDIENTE' ? 'pendiente de revisión' : venta.estado}). No se puede cargar de nuevo mientras siga vigente.</>}
    </p>
  );
}
const FORM_VACIO = {
  venta_servicio: '', venta_campana_id: '', venta_tarifa_id: '',
  venta_cups_luz: '', venta_cups_gas: '', venta_potencia_luz: '', venta_peaje_luz: '', venta_peaje_gas: '',
  venta_direccion: '', venta_codigo_postal: '', venta_localidad: '', venta_provincia: ''
};

export default function Ventas() {
  const { token } = useAuth();
  const headers = { Authorization: `Bearer ${token}` };

  const [campanas, setCampanas] = useState([]);
  const [tarifas, setTarifas] = useState([]);
  const [titular, setTitular] = useState(null);
  const [buscando, setBuscando] = useState(false);
  const [guardando, setGuardando] = useState(false);
  const [msg, setMsg] = useState('');
  const [bancoAuto, setBancoAuto] = useState(false);
  const [provinciaAuto, setProvinciaAuto] = useState(false);
  const [peajeLuzAuto, setPeajeLuzAuto] = useState(false);
  const [cupsProtegido, setCupsProtegido] = useState({ luz: null, gas: null });
  const [letraAuto, setLetraAuto] = useState(false);
  const [edicion, setEdicion] = useState(camposDe(null));

  const [nuevoTitular, setNuevoTitular] = useState(TITULAR_VACIO);

  const [form, setForm] = useState(FORM_VACIO);

  useEffect(() => {
    axios.get('http://localhost:3000/api/catalogo/campanas', { headers }).then(res => setCampanas(res.data));
    axios.get('http://localhost:3000/api/catalogo/tarifas', { headers }).then(res => setTarifas(res.data));
  }, []);

  // Al escribir el número de identidad se busca solo; si ya existe, se cargan sus datos
  const documentoNormalizado = normalizarDocumento(nuevoTitular.titular_dni);

  useEffect(() => {
    if (documentoNormalizado.length < 5) { setTitular(null); setBuscando(false); return; }
    let cancelado = false;
    setBuscando(true);
    const espera = setTimeout(() => {
      axios.get(`http://localhost:3000/api/titulares/dni/${encodeURIComponent(documentoNormalizado)}`, { headers })
        .then(res => {
          if (cancelado) return;
          setTitular(res.data);
          setEdicion(camposDe(res.data));
          setBancoAuto(false);
          if (res.data.titular_tipo_documento) {
            setNuevoTitular(prev => ({ ...prev, titular_tipo_documento: res.data.titular_tipo_documento }));
          }
        })
        .catch(() => { if (!cancelado) setTitular(null); })
        .finally(() => { if (!cancelado) setBuscando(false); });
    }, 400);
    return () => { cancelado = true; clearTimeout(espera); };
  }, [documentoNormalizado]);

  // Al completar el número (8 dígitos del NIF o X/Y/Z + 7 del NIE) se agrega la letra de control.
  // Solo cuando se escribe hacia adelante: si el asesor borra, no se vuelve a agregar.
  const cambiarDocumento = (valor) => {
    const nuevo = normalizarDocumento(valor);
    const anterior = normalizarDocumento(nuevoTitular.titular_dni);
    const completado = nuevo.length > anterior.length
      ? completarLetraControl(nuevoTitular.titular_tipo_documento, nuevo)
      : nuevo;
    setLetraAuto(completado !== nuevo);
    setNuevoTitular({ ...nuevoTitular, titular_dni: completado });
  };

  // Según el servicio se piden los CUPS: uno si es luz o gas, dos si es luz y gas
  const usaLuz = form.venta_servicio === 'LUZ' || form.venta_servicio === 'LUZ Y GAS';
  const usaGas = form.venta_servicio === 'GAS' || form.venta_servicio === 'LUZ Y GAS';

  // Al completar un CUPS se consulta si ya está cargado en una venta vigente (las canceladas y dadas de baja no cuentan)
  const consultarCups = (tipo, valor, activo) => {
    const cups = normalizarCups(valor);
    if (!activo || !/^ES\d{16}[A-Z]{2}(\d[A-Z])?$/.test(cups)) {
      setCupsProtegido(prev => (prev[tipo] ? { ...prev, [tipo]: null } : prev));
      return undefined;
    }
    let cancelado = false;
    const espera = setTimeout(() => {
      axios.get(`http://localhost:3000/api/ventas/cups/${cups}`, { headers })
        .then(res => { if (!cancelado) setCupsProtegido(prev => ({ ...prev, [tipo]: res.data.protegido ? res.data.venta : null })); })
        .catch(() => {});
    }, 400);
    return () => { cancelado = true; clearTimeout(espera); };
  };
  useEffect(() => consultarCups('luz', form.venta_cups_luz, usaLuz), [form.venta_cups_luz, usaLuz]);
  useEffect(() => consultarCups('gas', form.venta_cups_gas, usaGas), [form.venta_cups_gas, usaGas]);

  // El peaje de luz se completa solo con la potencia: hasta 15 kW es 2.0TD y por encima, 3.0TD.
  // Si el asesor eligió otro (por ejemplo 6.1TD de alta tensión) y sigue siendo compatible, no se pisa.
  const cambiarPotencia = (valor) => {
    const potencia = valor.replace(/[^0-9.,]/g, '').slice(0, 7);
    const sugerido = peajeLuzDesdePotencia(potencia);
    const sobrescribir = !!sugerido && (peajeLuzAuto || !form.venta_peaje_luz || !peajeLuzCompatible(form.venta_peaje_luz, potencia));
    setForm({ ...form, venta_potencia_luz: potencia, ...(sobrescribir ? { venta_peaje_luz: sugerido } : {}) });
    if (sobrescribir) setPeajeLuzAuto(true);
  };

  // La provincia se completa sola con el código postal (si el asesor la escribió a mano, no se pisa)
  const cambiarCodigoPostal = (valor) => {
    const cp = valor.replace(/\D/g, '').slice(0, 5);
    const detectada = provinciaDesdeCp(cp);
    const sobrescribir = provinciaAuto || !form.venta_provincia;
    setForm({ ...form, venta_codigo_postal: cp, ...(sobrescribir && detectada ? { venta_provincia: detectada } : {}) });
    if (sobrescribir && detectada) setProvinciaAuto(true);
  };

  // Los campos se editan sobre los datos del titular existente o sobre el formulario del nuevo
  const formActual = titular ? edicion : nuevoTitular;
  const setFormActual = titular ? setEdicion : setNuevoTitular;

  // Al escribir el IBAN se completa el banco; si el asesor edita el banco a mano, ya no se pisa
  const cambiarCampoTitular = (key, valor) => {
    if (key === 'titular_iban') {
      const detectado = bancoDesdeIban(valor);
      const sobrescribir = bancoAuto || !formActual.titular_banco;
      setFormActual({ ...formActual, titular_iban: valor, ...(sobrescribir ? { titular_banco: detectado } : {}) });
      if (sobrescribir) setBancoAuto(detectado !== '');
      return;
    }
    if (key === 'titular_banco') setBancoAuto(false);
    if (key === 'titular_fecha_nacimiento') {
      setFormActual({ ...formActual, titular_fecha_nacimiento: valor, titular_edad: calcularEdad(valor) });
      return;
    }
    setFormActual({ ...formActual, [key]: valor });
  };

  // ¿El asesor modificó algo de un titular que ya existe?
  const base = camposDe(titular);
  const hayCambios = !!titular && (
    CAMPOS_TITULAR.some(k => edicion[k] !== base[k]) ||
    (!!titular.titular_tipo_documento && nuevoTitular.titular_tipo_documento !== titular.titular_tipo_documento)
  );

  const handleGuardar = async () => {
    if (documentoNormalizado.length < 5) return setMsg('❌ Escribe el número de identidad del titular');
    if (!form.venta_servicio) return setMsg('❌ Selecciona qué contrata el cliente: Luz, Gas o Luz y Gas');
    if (!form.venta_campana_id) return setMsg('❌ Selecciona la campaña');
    if (usaLuz && !normalizarCups(form.venta_cups_luz)) return setMsg('❌ Escribe el CUPS de luz');
    if (usaLuz && !(Number(String(form.venta_potencia_luz).replace(',', '.')) > 0)) return setMsg('❌ Escribe la potencia de luz en kW');
    if (usaLuz && !form.venta_peaje_luz) return setMsg('❌ Selecciona el peaje de luz');
    if (usaLuz && !peajeLuzCompatible(form.venta_peaje_luz, form.venta_potencia_luz)) {
      return setMsg(`❌ El peaje ${form.venta_peaje_luz} no corresponde a ${form.venta_potencia_luz} kW (2.0TD hasta 15 kW; 3.0TD por encima)`);
    }
    const textoCupsProtegido = (tipo, venta) => (venta.libre_desde
      ? `❌ El CUPS de ${tipo} está en periodo de clawback (venta VT-${venta.venta_id}) hasta el ${fechaCorta(venta.libre_desde)}`
      : `❌ El CUPS de ${tipo} ya está cargado en la venta VT-${venta.venta_id}`);
    if (usaLuz && cupsProtegido.luz) return setMsg(textoCupsProtegido('luz', cupsProtegido.luz));
    if (usaGas && cupsProtegido.gas) return setMsg(textoCupsProtegido('gas', cupsProtegido.gas));
    if (usaGas && !normalizarCups(form.venta_cups_gas)) return setMsg('❌ Escribe el CUPS de gas');
    if (usaGas && !form.venta_peaje_gas) return setMsg('❌ Selecciona el peaje de acceso de gas');
    if (!form.venta_direccion.trim()) return setMsg('❌ Escribe la dirección del suministro');
    if (!/^\d{5}$/.test(form.venta_codigo_postal)) return setMsg('❌ El código postal debe tener 5 dígitos');
    if (!form.venta_localidad.trim() || !form.venta_provincia.trim()) return setMsg('❌ Completa la localidad y la provincia');
    if (!titular && (!nuevoTitular.titular_nombres.trim() || !nuevoTitular.titular_apellidos.trim())) {
      return setMsg('❌ Completa los nombres y apellidos del titular');
    }
    setGuardando(true); setMsg('');
    try {
      // Datos del titular tal como se ven en pantalla: quedan en la venta y, si hubo cambios,
      // se aplican a la ficha del cliente cuando el Back acepte la venta
      await axios.post('http://localhost:3000/api/ventas', {
        ...form,
        venta_titular_id: titular ? titular.titular_id : '',
        venta_titular_datos: JSON.stringify(
          titular
            ? { titular_tipo_documento: nuevoTitular.titular_tipo_documento, ...edicion }
            : { ...nuevoTitular, titular_dni: documentoNormalizado }
        ),
      }, { headers });

      setMsg('✅ Venta enviada. Quedó pendiente de revisión del Back');
      setTitular(null); setNuevoTitular(TITULAR_VACIO); setBancoAuto(false); setProvinciaAuto(false); setPeajeLuzAuto(false); setCupsProtegido({ luz: null, gas: null });
      setForm(FORM_VACIO);
    } catch (err) {
      setMsg(`❌ No se guardó la venta: ${err.response?.data?.mensaje || 'no hay conexión con el servidor'}. Revisa los datos y vuelve a intentarlo.`);
    }
    finally { setGuardando(false); }
  };

  return (
    <Layout>
      <h2 className="text-xl font-bold text-gray-800 mb-6">Nueva Venta</h2>
      {msg && <div className="mb-4 text-sm p-3 rounded-lg bg-gray-50 text-gray-700">{msg}</div>}

      {/* Datos del Titular */}
      <div className="bg-white rounded-xl shadow p-5 mb-5">
        <h3 className="font-semibold text-gray-700 mb-3">Datos del Titular</h3>

        <div className="grid grid-cols-12 gap-3 mb-2">
          <div className="col-span-12 md:col-span-3">
            <label className="text-xs text-gray-500">Tipo de documento</label>
            <select className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm"
              value={nuevoTitular.titular_tipo_documento}
              onChange={(e) => { setLetraAuto(false); setNuevoTitular({ ...nuevoTitular, titular_tipo_documento: e.target.value }); }}>
              {TIPOS_DOCUMENTO.map(t => <option key={t} value={t}>{t}</option>)}
            </select>
          </div>
          <div className="col-span-12 md:col-span-4">
            <label className="text-xs text-gray-500">Número de identidad</label>
            <input className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm" maxLength={20}
              placeholder={nuevoTitular.titular_tipo_documento === 'PASAPORTE' ? 'Número de pasaporte' : 'Ej: 12345678Z'}
              value={nuevoTitular.titular_dni}
              onChange={(e) => cambiarDocumento(e.target.value)} />
          </div>
        </div>

        <div className="mb-4 min-h-5 text-xs">
          {buscando ? (
            <p className="text-gray-400">Buscando titular...</p>
          ) : titular ? (
            <p className="text-green-700 bg-green-50 rounded-lg px-3 py-2">
              ✓ Titular existente (ID {titular.titular_id}): se cargaron sus datos. Puedes editarlos.
            </p>
          ) : documentoNormalizado.length >= 5 ? (
            <p className="text-gray-600 bg-gray-50 rounded-lg px-3 py-2">
              Cliente nuevo: completa sus datos. Se registrará cuando el Back acepte la venta.
            </p>
          ) : null}
          {letraAuto && (
            <p className="text-green-600 mt-1">Letra de control agregada automáticamente</p>
          )}
          {documentoValido(nuevoTitular.titular_tipo_documento, nuevoTitular.titular_dni) === false && (
            <p className="text-red-600 mt-1">⚠ {nuevoTitular.titular_tipo_documento} no válido, revísalo</p>
          )}
        </div>

        <div className="grid grid-cols-12 gap-3">
          {[
            ['titular_nombres','Nombres','col-span-12 md:col-span-6'],['titular_apellidos','Apellidos','col-span-12 md:col-span-6'],
            ['titular_nacionalidad','Nacionalidad','col-span-12 md:col-span-4'],['titular_telefono_fijo','Teléfono Fijo','col-span-12 md:col-span-4'],
            ['titular_telefono_movil','Teléfono Móvil','col-span-12 md:col-span-4'],
            ['titular_iban','IBAN','col-span-12 md:col-span-7'],['titular_banco','Banco','col-span-12 md:col-span-5'],
            ['titular_correo','Correo','col-span-12 md:col-span-6'],
            ['titular_fecha_nacimiento','Fecha Nacimiento','col-span-12 md:col-span-4'],['titular_edad','Edad','col-span-12 md:col-span-2']
          ].map(([key, label, ancho]) => {
            const valor = formActual[key] ?? '';
            return (
              <div key={key} className={ancho}>
                <label className="text-xs text-gray-500">{label}</label>
                <input className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm disabled:bg-gray-100 disabled:text-gray-600"
                  type={key === 'titular_fecha_nacimiento' ? 'date' : 'text'}
                  disabled={key === 'titular_edad' && !!formActual.titular_fecha_nacimiento}
                  title={key === 'titular_edad' && formActual.titular_fecha_nacimiento ? 'Se calcula con la fecha de nacimiento' : undefined}
                  value={key === 'titular_fecha_nacimiento' ? String(valor).slice(0, 10) : valor}
                  onChange={(e) => cambiarCampoTitular(key, e.target.value)} />
                {key === 'titular_banco' && bancoAuto && (
                  <p className="text-xs text-green-600 mt-1">Detectado por el IBAN</p>
                )}
                {key === 'titular_iban' && ibanEspanolValido(formActual.titular_iban) === true && (
                  <p className="text-xs text-green-600 mt-1">✓ IBAN válido</p>
                )}
                {key === 'titular_iban' && ibanEspanolValido(formActual.titular_iban) === false && (
                  <p className="text-xs text-red-600 mt-1">⚠ IBAN no válido, revísalo</p>
                )}
              </div>
            );
          })}
        </div>

        {hayCambios && (
          <p className="mt-4 text-xs text-amber-700 bg-amber-50 rounded-lg px-3 py-2">
            Modificaste datos del titular. Se guardarán en su ficha cuando el Back acepte la venta.
          </p>
        )}

      </div>

      {/* Datos de Venta */}
      <div className="bg-white rounded-xl shadow p-5 mb-5">
        <h3 className="font-semibold text-gray-700 mb-3">Datos de Venta</h3>
        <div className="grid grid-cols-12 gap-3">
          <div className="col-span-12 md:col-span-4">
            <label className="text-xs text-gray-500">Servicio contratado</label>
            <select className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm"
              value={form.venta_servicio} onChange={(e) => setForm({ ...form, venta_servicio: e.target.value })}>
              <option value="">Seleccionar servicio</option>
              {SERVICIOS.map(sv => <option key={sv} value={sv}>{sv}</option>)}
            </select>
          </div>
          <div className="col-span-12 md:col-span-4">
            <label className="text-xs text-gray-500">Campaña</label>
            <select className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm"
              value={form.venta_campana_id} onChange={(e) => setForm({ ...form, venta_campana_id: e.target.value })}>
              <option value="">Seleccionar campaña</option>
              {campanas.map(c => <option key={c.campana_id} value={c.campana_id}>{c.campana_nombre}</option>)}
            </select>
          </div>
          <div className="col-span-12 md:col-span-4">
            <label className="text-xs text-gray-500">Tarifa</label>
            <select className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm"
              value={form.venta_tarifa_id} onChange={(e) => setForm({ ...form, venta_tarifa_id: e.target.value })}>
              <option value="">Seleccionar tarifa</option>
              {tarifas.map(t => <option key={t.tarifa_id} value={t.tarifa_id}>{t.tarifa_nombre}</option>)}
            </select>
          </div>
        </div>
      </div>

      {/* Datos del suministro */}
      <div className="bg-white rounded-xl shadow p-5 mb-5">
        <h3 className="font-semibold text-gray-700 mb-3">Datos del suministro</h3>
        {!form.venta_servicio ? (
          <p className="text-xs text-gray-500 mb-3">Selecciona el servicio contratado para pedir los CUPS.</p>
        ) : null}
        <div className="grid grid-cols-12 gap-3">
          {usaLuz && (
            <div className="col-span-12 grid grid-cols-12 gap-3">
              <div className="col-span-12 md:col-span-5">
                <label className="text-xs text-gray-500">CUPS de luz</label>
                <input className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm font-mono" maxLength={22}
                  placeholder="ES0000000000000000AA"
                  value={form.venta_cups_luz}
                  onChange={(e) => setForm({ ...form, venta_cups_luz: normalizarCups(e.target.value) })} />
                {cupsEstado(form.venta_cups_luz) === true && <p className="text-xs text-green-600 mt-1">✓ CUPS válido</p>}
                {cupsEstado(form.venta_cups_luz) === false && <p className="text-xs text-red-600 mt-1">⚠ CUPS no válido, revísalo</p>}
                <AvisoCups venta={cupsProtegido.luz} />
              </div>
              <div className="col-span-6 md:col-span-2">
                <label className="text-xs text-gray-500">Potencia (kW)</label>
                <input className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm" inputMode="decimal"
                  placeholder="4.6"
                  value={form.venta_potencia_luz}
                  onChange={(e) => cambiarPotencia(e.target.value)} />
              </div>
              <div className="col-span-6 md:col-span-2">
                <label className="text-xs text-gray-500">Peaje de luz</label>
                <select className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm"
                  value={form.venta_peaje_luz}
                  onChange={(e) => { setPeajeLuzAuto(false); setForm({ ...form, venta_peaje_luz: e.target.value }); }}>
                  <option value="">Elegir</option>
                  {PEAJES_LUZ.map(pj => <option key={pj} value={pj}>{pj}</option>)}
                </select>
                {peajeLuzAuto && <p className="text-xs text-green-600 mt-1">Automático</p>}
              </div>
            </div>
          )}
          {usaGas && (
            <div className="col-span-12 grid grid-cols-12 gap-3">
              <div className="col-span-12 md:col-span-5">
                <label className="text-xs text-gray-500">CUPS de gas</label>
                <input className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm font-mono" maxLength={22}
                  placeholder="ES0000000000000000AA"
                  value={form.venta_cups_gas}
                  onChange={(e) => setForm({ ...form, venta_cups_gas: normalizarCups(e.target.value) })} />
                {cupsEstado(form.venta_cups_gas) === true && <p className="text-xs text-green-600 mt-1">✓ CUPS válido</p>}
                {cupsEstado(form.venta_cups_gas) === false && <p className="text-xs text-red-600 mt-1">⚠ CUPS no válido, revísalo</p>}
                <AvisoCups venta={cupsProtegido.gas} />
              </div>
              <div className="col-span-6 md:col-span-2">
                <label className="text-xs text-gray-500">Peaje de gas</label>
                <select className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm"
                  value={form.venta_peaje_gas} onChange={(e) => setForm({ ...form, venta_peaje_gas: e.target.value })}>
                  <option value="">Elegir</option>
                  {PEAJES_GAS.map(pj => <option key={pj} value={pj}>{pj}</option>)}
                </select>
              </div>
            </div>
          )}
          <div className="col-span-12">
            <label className="text-xs text-gray-500">Dirección</label>
            <input className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm" maxLength={255}
              value={form.venta_direccion} onChange={(e) => setForm({ ...form, venta_direccion: e.target.value })} />
          </div>
          <div className="col-span-12 md:col-span-2">
            <label className="text-xs text-gray-500">Código postal</label>
            <input className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm" inputMode="numeric" maxLength={5}
              value={form.venta_codigo_postal} onChange={(e) => cambiarCodigoPostal(e.target.value)} />
          </div>
          <div className="col-span-12 md:col-span-5">
            <label className="text-xs text-gray-500">Localidad</label>
            <input className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm" maxLength={100}
              value={form.venta_localidad} onChange={(e) => setForm({ ...form, venta_localidad: e.target.value })} />
          </div>
          <div className="col-span-12 md:col-span-5">
            <label className="text-xs text-gray-500">Provincia</label>
            <input className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm" maxLength={100}
              value={form.venta_provincia}
              onChange={(e) => { setProvinciaAuto(false); setForm({ ...form, venta_provincia: e.target.value }); }} />
            {provinciaAuto && <p className="text-xs text-green-600 mt-1">Detectada por el código postal</p>}
          </div>
        </div>
      </div>

      <button onClick={handleGuardar} disabled={guardando}
        className="bg-brand-600 hover:bg-brand-700 text-white px-6 py-2 rounded-lg text-sm font-medium transition">
        {guardando ? 'Guardando...' : 'Guardar Venta'}
      </button>
    </Layout>
  );
}
