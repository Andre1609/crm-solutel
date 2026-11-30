import { calcularEdad } from './edad';

// IBAN en grupos de 4 para leerlo fácil: ES02 2100 1814 2102 0082 8501
export const formatearIban = (iban) =>
  String(iban || '').replace(/\s+/g, '').toUpperCase().replace(/(.{4})/g, '$1 ').trim();

// 1990-05-17 -> 17/05/1990 (36 años)
export function formatearNacimiento(fecha) {
  const f = String(fecha || '').slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(f)) return '';
  const edad = calcularEdad(f);
  return `${f.split('-').reverse().join('/')}${edad ? ` (${edad} años)` : ''}`;
}

// Filas [etiqueta, valor] de la ficha del cliente, tal como quedaron en esa venta
export function filasCliente(venta) {
  const d = venta.titular_datos || {};
  return [
    ['IBAN', formatearIban(d.titular_iban)],
    ['Fecha de nacimiento', formatearNacimiento(d.titular_fecha_nacimiento)],
  ].filter(([, valor]) => valor);
}
