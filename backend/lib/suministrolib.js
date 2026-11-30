// Datos del suministro que el asesor registra con la venta (CUPS, potencia, peaje y dirección)
const LETRAS = 'TRWAGMYFPDXBNJZSQVHLCKE';
const PEAJES_GAS = ['RL1', 'RL2', 'RL3'];
// 2.0TD: baja tensión hasta 15 kW. 3.0TD: baja tensión de más de 15 kW. 6.1TD a 6.4TD: alta tensión (según el nivel de tensión)
const PEAJES_LUZ = ['2.0TD', '3.0TD', '6.1TD', '6.2TD', '6.3TD', '6.4TD'];
const LIMITE_2_0TD_KW = 15;

// Una venta cancelada o dada de baja libera su CUPS; en cualquier otro estado el CUPS queda protegido.
// Si algún estado debe liberar (o proteger) el CUPS, solo se cambia esta lista.
const ESTADOS_QUE_LIBERAN_CUPS = ['CANCELADO', 'BAJA', 'BAJA NO RECUPERADA', 'VERI KO', 'VOLTEADA'];

// CUPS en mayúsculas y sin espacios ni guiones
const normalizarCups = (valor) => String(valor || '').toUpperCase().replace(/[\s\-]/g, '');

// ES + 16 dígitos + 2 letras de control (+ 2 caracteres opcionales del punto de medida)
const formatoCupsValido = (c) => /^ES\d{16}[A-Z]{2}(\d[A-Z])?$/.test(c);

// Las 2 letras de control salen de los 16 dígitos: (número mod 529) -> cociente y resto sobre 23
const letrasCups = (c) => {
  const resto = Number(BigInt(c.slice(2, 18)) % 529n);
  return LETRAS[Math.floor(resto / 23)] + LETRAS[resto % 23];
};
const cupsValido = (valor) => {
  const c = normalizarCups(valor);
  return formatoCupsValido(c) && letrasCups(c) === c.slice(18, 20);
};

// Valida y limpia el suministro según el servicio contratado. Devuelve { error } o { datos }.
const validarSuministro = (body, servicio) => {
  const usaLuz = servicio === 'LUZ' || servicio === 'LUZ Y GAS';
  const usaGas = servicio === 'GAS' || servicio === 'LUZ Y GAS';
  const datos = { cups_luz: null, cups_gas: null, potencia_luz: null, peaje_luz: null, peaje_gas: null };

  if (usaLuz) {
    const cups = normalizarCups(body.venta_cups_luz);
    if (!cups) return { error: 'Escribe el CUPS de luz' };
    if (!formatoCupsValido(cups)) return { error: 'El CUPS de luz no tiene un formato válido' };
    const potencia = Number(String(body.venta_potencia_luz || '').replace(',', '.'));
    if (!(potencia > 0 && potencia < 1000)) return { error: 'Escribe la potencia de luz en kW' };
    // Si no llega el peaje, se deduce de la potencia
    const peajeLuz = body.venta_peaje_luz || (potencia <= LIMITE_2_0TD_KW ? '2.0TD' : '3.0TD');
    if (!PEAJES_LUZ.includes(peajeLuz)) return { error: 'Selecciona el peaje de luz (2.0TD, 3.0TD, 6.1TD...)' };
    if (peajeLuz === '2.0TD' && potencia > LIMITE_2_0TD_KW) return { error: `El peaje 2.0TD es solo para potencias de hasta ${LIMITE_2_0TD_KW} kW` };
    if (peajeLuz === '3.0TD' && potencia <= LIMITE_2_0TD_KW) return { error: `El peaje 3.0TD es para potencias de más de ${LIMITE_2_0TD_KW} kW` };
    datos.cups_luz = cups;
    datos.potencia_luz = potencia;
    datos.peaje_luz = peajeLuz;
  }
  if (usaGas) {
    const cups = normalizarCups(body.venta_cups_gas);
    if (!cups) return { error: 'Escribe el CUPS de gas' };
    if (!formatoCupsValido(cups)) return { error: 'El CUPS de gas no tiene un formato válido' };
    if (!PEAJES_GAS.includes(body.venta_peaje_gas)) return { error: 'Selecciona el peaje de acceso de gas (RL1, RL2 o RL3)' };
    datos.cups_gas = cups;
    datos.peaje_gas = body.venta_peaje_gas;
  }
  if (usaLuz && usaGas && datos.cups_luz === datos.cups_gas) {
    return { error: 'El CUPS de luz y el de gas deben ser distintos' };
  }

  const direccion = String(body.venta_direccion || '').trim().slice(0, 255);
  const codigoPostal = String(body.venta_codigo_postal || '').trim();
  const localidad = String(body.venta_localidad || '').trim().slice(0, 100);
  const provincia = String(body.venta_provincia || '').trim().slice(0, 100);
  if (!direccion) return { error: 'Escribe la dirección del suministro' };
  if (!/^\d{5}$/.test(codigoPostal)) return { error: 'El código postal debe tener 5 dígitos' };
  if (!localidad) return { error: 'Escribe la localidad' };
  if (!provincia) return { error: 'Escribe la provincia' };

  return { datos: { ...datos, direccion, codigo_postal: codigoPostal, localidad, provincia } };
};

module.exports = { ESTADOS_QUE_LIBERAN_CUPS, PEAJES_GAS, PEAJES_LUZ, normalizarCups, formatoCupsValido, cupsValido, validarSuministro };
