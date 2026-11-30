// Edad en años cumplidos a partir de una fecha AAAA-MM-DD. Devuelve '' si la fecha no es válida.
export function calcularEdad(fecha) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(fecha || ''));
  if (!m) return '';
  const hoy = new Date();
  let edad = hoy.getFullYear() - Number(m[1]);
  const mes = hoy.getMonth() + 1 - Number(m[2]);
  if (mes < 0 || (mes === 0 && hoy.getDate() < Number(m[3]))) edad--;
  return edad >= 0 && edad <= 120 ? String(edad) : '';
}
