// CUPS, provincias y filas de suministro para mostrar en las pantallas
const LETRAS = 'TRWAGMYFPDXBNJZSQVHLCKE';

// CUPS en mayúsculas y sin espacios ni guiones
export const normalizarCups = (valor) => String(valor || '').toUpperCase().replace(/[\s-]/g, '');

// true / false cuando tiene al menos 20 caracteres; null mientras se está escribiendo.
// Revisa el formato (ES + 16 dígitos + 2 letras + sufijo opcional) y las 2 letras de control.
export function cupsEstado(valor) {
  const c = normalizarCups(valor);
  if (c.length < 20) return null;
  if (!/^ES\d{16}[A-Z]{2}(\d[A-Z])?$/.test(c)) return false;
  const resto = Number(BigInt(c.slice(2, 18)) % 529n);
  return LETRAS[Math.floor(resto / 23)] + LETRAS[resto % 23] === c.slice(18, 20);
}

// Los 2 primeros dígitos del código postal identifican la provincia
const PROVINCIAS = [
  'Álava', 'Albacete', 'Alicante', 'Almería', 'Ávila', 'Badajoz', 'Baleares', 'Barcelona', 'Burgos', 'Cáceres',
  'Cádiz', 'Castellón', 'Ciudad Real', 'Córdoba', 'A Coruña', 'Cuenca', 'Girona', 'Granada', 'Guadalajara', 'Gipuzkoa',
  'Huelva', 'Huesca', 'Jaén', 'León', 'Lleida', 'La Rioja', 'Lugo', 'Madrid', 'Málaga', 'Murcia',
  'Navarra', 'Ourense', 'Asturias', 'Palencia', 'Las Palmas', 'Pontevedra', 'Salamanca', 'Santa Cruz de Tenerife', 'Cantabria', 'Segovia',
  'Sevilla', 'Soria', 'Tarragona', 'Teruel', 'Toledo', 'Valencia', 'Valladolid', 'Bizkaia', 'Zamora', 'Zaragoza',
  'Ceuta', 'Melilla',
];
export function provinciaDesdeCp(cp) {
  if (!/^\d{5}$/.test(cp)) return '';
  const n = Number(cp.slice(0, 2));
  return n >= 1 && n <= 52 ? PROVINCIAS[n - 1] : '';
}

export const PEAJES_GAS = ['RL1', 'RL2', 'RL3'];

// 2.0TD: baja tensión hasta 15 kW. 3.0TD: baja tensión de más de 15 kW.
// 6.1TD a 6.4TD dependen del nivel de tensión (alta tensión), no de la potencia.
export const PEAJES_LUZ = ['2.0TD', '3.0TD', '6.1TD', '6.2TD', '6.3TD', '6.4TD'];
const LIMITE_2_0TD_KW = 15;

// Peaje que corresponde a la potencia ('' si todavía no hay una potencia válida)
export function peajeLuzDesdePotencia(potencia) {
  const kw = Number(String(potencia).replace(',', '.'));
  if (!(kw > 0)) return '';
  return kw <= LIMITE_2_0TD_KW ? '2.0TD' : '3.0TD';
}

// ¿El peaje elegido encaja con la potencia? (6.x depende de la tensión, así que siempre encaja)
export function peajeLuzCompatible(peaje, potencia) {
  const kw = Number(String(potencia).replace(',', '.'));
  if (!(kw > 0)) return true;
  if (peaje === '2.0TD') return kw <= LIMITE_2_0TD_KW;
  if (peaje === '3.0TD') return kw > LIMITE_2_0TD_KW;
  return true;
}

// Filas [etiqueta, valor] del suministro de una venta; solo las que tienen dato
export function filasSuministro(v) {
  const potencia = v.venta_potencia_luz !== null && v.venta_potencia_luz !== undefined && v.venta_potencia_luz !== ''
    ? `${Number(v.venta_potencia_luz)} kW` : '';
  return [
    ['CUPS de luz', v.venta_cups_luz],
    ['Potencia de luz', potencia],
    ['Peaje de luz', v.venta_peaje_luz],
    ['CUPS de gas', v.venta_cups_gas],
    ['Peaje de acceso de gas', v.venta_peaje_gas],
    ['Dirección', v.venta_direccion],
    ['Código postal', v.venta_codigo_postal],
    ['Localidad', v.venta_localidad],
    ['Provincia', v.venta_provincia],
  ].filter(([, valor]) => valor);
}
