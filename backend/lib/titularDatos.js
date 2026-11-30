// Datos del titular que viajan con cada venta:
//  - datos: "foto" del titular tal como quedó en esa venta (no cambia aunque la ficha se edite después)
//  - cambios: lo que el asesor modificó respecto a la ficha; se aplica al titular cuando el Back acepta la venta
const CAMPOS = [
  'titular_tipo_documento', 'titular_nombres', 'titular_apellidos', 'titular_nacionalidad',
  'titular_fecha_nacimiento', 'titular_edad', 'titular_telefono_fijo', 'titular_telefono_movil',
  'titular_correo', 'titular_banco', 'titular_iban',
];
const TIPOS_DOCUMENTO = ['NIF', 'NIE', 'PASAPORTE'];

// Largo máximo de cada columna de la tabla titulares
const LIMITES = {
  titular_nombres: 100, titular_apellidos: 100, titular_nacionalidad: 80, titular_telefono_fijo: 20,
  titular_telefono_movil: 20, titular_correo: 150, titular_banco: 100, titular_iban: 50,
};

// Documento sin espacios, guiones ni puntos y en mayúsculas
const normalizarDocumento = (valor) => String(valor || '').toUpperCase().replace(/[\s.\-]/g, '');
const SQL_DOCUMENTO = "UPPER(REPLACE(REPLACE(REPLACE(titular_dni, ' ', ''), '-', ''), '.', ''))";

const dos = (n) => String(n).padStart(2, '0');

// Cualquier valor a texto simple; las fechas de MySQL salen como AAAA-MM-DD
const texto = (v) => {
  if (v === null || v === undefined) return '';
  if (v instanceof Date) return `${v.getFullYear()}-${dos(v.getMonth() + 1)}-${dos(v.getDate())}`;
  return String(v).trim();
};

const calcularEdad = (fecha) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(texto(fecha));
  if (!m) return '';
  const hoy = new Date();
  let edad = hoy.getFullYear() - Number(m[1]);
  const mes = hoy.getMonth() + 1 - Number(m[2]);
  if (mes < 0 || (mes === 0 && hoy.getDate() < Number(m[3]))) edad--;
  return edad >= 0 && edad <= 120 ? String(edad) : '';
};

const parseJSON = (s) => {
  if (!s) return null;
  try { return JSON.parse(s); } catch { return null; }
};

// actual: fila de la tabla titulares; propuesto: datos que mandó el asesor
const construirDatos = (actual, propuesto) => {
  const base = {};
  for (const k of CAMPOS) base[k] = texto(actual[k]);
  // La edad siempre sale de la fecha de nacimiento
  if (base.titular_fecha_nacimiento) base.titular_edad = calcularEdad(base.titular_fecha_nacimiento);

  const datos = { titular_dni: normalizarDocumento(actual.titular_dni).slice(0, 20), ...base };
  const p = propuesto && typeof propuesto === 'object' ? propuesto : {};
  for (const k of CAMPOS) {
    if (!(k in p)) continue;
    let valor = texto(p[k]).slice(0, LIMITES[k] || 255);
    if (k === 'titular_tipo_documento' && !TIPOS_DOCUMENTO.includes(valor)) valor = base[k];
    if (k === 'titular_fecha_nacimiento' && !/^\d{4}-\d{2}-\d{2}$/.test(valor)) valor = '';
    if (k === 'titular_edad' && !/^\d{1,3}$/.test(valor)) valor = '';
    datos[k] = valor;
  }
  if (datos.titular_fecha_nacimiento) datos.titular_edad = calcularEdad(datos.titular_fecha_nacimiento);

  const cambios = {};
  for (const k of CAMPOS) if (datos[k] !== base[k]) cambios[k] = { antes: base[k], despues: datos[k] };
  return { datos, cambios };
};

module.exports = { CAMPOS, TIPOS_DOCUMENTO, texto, calcularEdad, parseJSON, construirDatos, normalizarDocumento, SQL_DOCUMENTO };
