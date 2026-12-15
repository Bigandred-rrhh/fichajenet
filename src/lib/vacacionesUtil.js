// src/lib/vacacionesUtil.js
// Cálculo de días de vacaciones: laborables (L-V) sin festivos nacionales + arrastre hasta el 31 de enero.

export const DIAS_DERECHO = 22;

// Primer año con control en la aplicación. Los sobrantes solo se arrastran desde este año en adelante
// (no se inventa un saldo de 22 días para años anteriores en los que la app no se usaba).
export const PRIMER_ANYO_CONTROL = 2026;

const pad = (n) => String(n).padStart(2, "0");
const iso = (y, m, d) => `${y}-${pad(m)}-${pad(d)}`;          // m = 1..12
const parseISO = (s) => { const [y, m, d] = s.slice(0, 10).split("-").map(Number); return new Date(y, m - 1, d); };
const aISO = (d) => iso(d.getFullYear(), d.getMonth() + 1, d.getDate());

// Domingo de Pascua (algoritmo de Meeus/Jones/Butcher)
function pascua(y) {
  const a = y % 19, b = Math.floor(y / 100), c = y % 100;
  const d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const mes = Math.floor((h + l - 7 * m + 114) / 31);
  const dia = ((h + l - 7 * m + 114) % 31) + 1;
  return new Date(y, mes - 1, dia);
}

// ── Festivos aplicables: España + Andalucía + Marbella ────────────────────────────────────────────
// Nacionales: 1 ene, 6 ene, Viernes Santo, 1 may, 15 ago, 12 oct, 1 nov, 6 dic, 8 dic, 25 dic.
// Andalucía:  28 feb (Día de Andalucía) y Jueves Santo.
// Si un festivo nacional o autonómico cae en DOMINGO, se traslada al LUNES.
// (Si cae en sábado no se traslada.)
const FIJOS_NACIONALES = [[1, 1], [1, 6], [5, 1], [8, 15], [10, 12], [11, 1], [12, 6], [12, 8], [12, 25]];
const FIJOS_ANDALUCIA  = [[2, 28]];

// Fiestas LOCALES de Marbella (las fija el Ayuntamiento y se publican cada año en el BOJA).
// Por defecto: 11 de junio (San Bernabé) y 19 de octubre. Si algún año cambian, añade aquí el año
// con sus dos fechas, por ejemplo: 2028: ["2028-06-12", "2028-10-19"]
const LOCALES_MARBELLA_POR_ANYO = {
  // 2026: ["2026-06-11", "2026-10-19"],
  // 2027: ["2027-06-11", "2027-10-19"],
};
const localesMarbella = (y) => LOCALES_MARBELLA_POR_ANYO[y] || [iso(y, 6, 11), iso(y, 10, 19)];

const cacheFestivos = {};
export function festivosDelAnyo(y) {
  if (cacheFestivos[y]) return cacheFestivos[y];
  const s = new Set();
  [...FIJOS_NACIONALES, ...FIJOS_ANDALUCIA].forEach(([m, d]) => {
    const f = new Date(y, m - 1, d);
    if (f.getDay() === 0) f.setDate(f.getDate() + 1);          // domingo → lunes
    s.add(aISO(f));
  });
  const vs = pascua(y);
  const vSanto = new Date(vs); vSanto.setDate(vs.getDate() - 2);   // Viernes Santo
  const jSanto = new Date(vs); jSanto.setDate(vs.getDate() - 3);   // Jueves Santo (Andalucía)
  s.add(aISO(vSanto)); s.add(aISO(jSanto));
  localesMarbella(y).forEach(f => s.add(f));
  cacheFestivos[y] = s;
  return s;
}
export const esFestivo = (fechaISO) => festivosDelAnyo(Number(fechaISO.slice(0, 4))).has(fechaISO);

// Recorre los días de un rango y llama a fn(fecha, esLaborable, esFestivoLaborable)
function recorrer(ini, fin, fn) {
  if (!ini || !fin) return;
  const d1 = parseISO(ini), d2 = parseISO(fin);
  if (d2 < d1) return;
  const cur = new Date(d1);
  while (cur <= d2) {
    const dow = cur.getDay();
    const s = aISO(cur);
    const finde = dow === 0 || dow === 6;
    const fest = esFestivo(s);
    fn(new Date(cur), !finde && !fest, !finde && fest, s);
    cur.setDate(cur.getDate() + 1);
  }
}

// Días laborables de un rango: lunes-viernes SIN festivos nacionales
export function diasLaborables(ini, fin) {
  let n = 0;
  recorrer(ini, fin, (_d, lab) => { if (lab) n++; });
  return n;
}

// Festivos nacionales que caen entre lunes y viernes dentro del rango (no se descuentan)
export function festivosEnRango(ini, fin) {
  const r = [];
  recorrer(ini, fin, (_d, _lab, festLab, s) => { if (festLab) r.push(s); });
  return r;
}

// Acumula días laborables por año y, aparte, los de enero de cada año
function acumular(solicitudes, empleadoId, estados) {
  const tomados = {}, enero = {};
  solicitudes
    .filter(s => s.empleadoId === empleadoId && estados.includes(s.estado))
    .forEach(s => recorrer(s.fechaInicio, s.fechaFin, (d, lab) => {
      if (!lab) return;
      const y = d.getFullYear();
      tomados[y] = (tomados[y] || 0) + 1;
      if (d.getMonth() === 0) enero[y] = (enero[y] || 0) + 1;
    }));
  return { tomados, enero };
}

// Saldo de cada año con arrastre: los días de enero del año Y se descuentan primero
// de lo que sobró del año Y-1; lo que exceda de ese sobrante cuenta contra el año Y.
function calculo(acc, y, memo = {}) {
  if (memo[y]) return memo[y];
  const prevDisp = y - 1 >= PRIMER_ANYO_CONTROL ? calculo(acc, y - 1, memo).pendienteAntes : 0;
  const cargoPrev = Math.min(acc.enero[y] || 0, prevDisp);
  const propio = (acc.tomados[y] || 0) - cargoPrev;
  memo[y] = { prevDisp, cargoPrev, propio, pendienteAntes: Math.max(0, DIAS_DERECHO - propio) };
  return memo[y];
}

function saldo(acc, y) {
  const memo = {};
  const c = calculo(acc, y, memo);
  const sig = calculo(acc, y + 1, memo);        // enero del año siguiente descontado de este año
  return { propio: c.propio, cargoPrev: c.cargoPrev, prevDisp: c.prevDisp, cargoSig: sig.cargoPrev, final: c.propio + sig.cargoPrev };
}

// Resumen de un empleado para un año (cuenta solicitudes pendientes + aprobadas; las aprobadas por separado)
export function resumenVacaciones(solicitudes, empleadoId, anyo) {
  const A = saldo(acumular(solicitudes, empleadoId, ["pendiente", "aprobada"]), anyo);
  const B = saldo(acumular(solicitudes, empleadoId, ["aprobada"]), anyo);
  return {
    reservados: A.final,
    aprobados: B.final,
    restantes: Math.max(0, DIAS_DERECHO - A.final),
    delAnterior: A.cargoPrev,                                   // días de enero de este año descontados del año anterior
    delSiguiente: A.cargoSig,                                   // días de enero del año siguiente descontados de este año
    sobranteAnterior: Math.max(0, A.prevDisp - A.cargoPrev),    // sobrante del año anterior aún utilizable hasta el 31/01
  };
}

// ¿Cabe una nueva solicitud? Comprueba los años afectados (incluido el anterior por el arrastre de enero)
export function puedeSolicitar(solicitudes, empleadoId, ini, fin) {
  const nueva = { empleadoId, fechaInicio: ini, fechaFin: fin, estado: "pendiente" };
  const y0 = Number(ini.slice(0, 4)), y1 = Number(fin.slice(0, 4));
  for (let y = y0 - 1; y <= y1; y++) {
    const antes = resumenVacaciones(solicitudes, empleadoId, y).reservados;
    const despues = resumenVacaciones([...solicitudes, nueva], empleadoId, y).reservados;
    if (despues > DIAS_DERECHO && despues > antes) {
      return { ok: false, anyo: y, quedan: Math.max(0, DIAS_DERECHO - antes) };
    }
  }
  return { ok: true };
}
