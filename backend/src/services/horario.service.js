// Horario de atención de El Callejón y festivos colombianos.
// Abre viernes, sábado, domingo y festivos, de 5:00 p.m. a 11:30 p.m.
// El aviso automático solo se envía en los días que no son de servicio.

const ZONA_HORARIA = "America/Bogota";

const MENSAJE_FUERA_DE_SERVICIO =
  "🍕 Hoy no tenemos servicio.\n\n" +
  "Abrimos viernes, sábado, domingo y festivos de 5:00 p.m. a 11:30 p.m.\n\n" +
  "Te esperamos.";

const formateadorBogota = new Intl.DateTimeFormat("en-CA", {
  timeZone: ZONA_HORARIA,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

const partesFechaBogota = (fecha = new Date()) => {
  const partes = Object.fromEntries(
    formateadorBogota
      .formatToParts(fecha)
      .filter((parte) => parte.type !== "literal")
      .map((parte) => [parte.type, Number(parte.value)])
  );

  return { year: partes.year, month: partes.month, day: partes.day };
};

const aFechaUtc = (year, month, day) => new Date(Date.UTC(year, month - 1, day));

const sumarDias = (fecha, dias) =>
  new Date(fecha.getTime() + dias * 24 * 60 * 60 * 1000);

const siguienteLunes = (fecha) => {
  const dia = fecha.getUTCDay();
  return sumarDias(fecha, (8 - dia) % 7);
};

// Algoritmo de Meeus/Jones/Butcher para el Domingo de Pascua.
const calcularDomingoPascua = (year) => {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  const day = ((h + l - 7 * m + 114) % 31) + 1;

  return aFechaUtc(year, month, day);
};

const festivosPorAnio = new Map();

// Los 18 festivos nacionales de Colombia, incluidos los trasladados a lunes.
const calcularFestivos = (year) => {
  const existentes = festivosPorAnio.get(year);
  if (existentes) return existentes;

  const fechas = [];
  const agregar = (fecha) => fechas.push(fecha);
  const fijo = (month, day) => agregar(aFechaUtc(year, month, day));
  const trasladado = (month, day) =>
    agregar(siguienteLunes(aFechaUtc(year, month, day)));

  fijo(1, 1);
  trasladado(1, 6);
  trasladado(3, 19);
  fijo(5, 1);
  trasladado(6, 29);
  fijo(7, 20);
  fijo(8, 7);
  trasladado(8, 15);
  trasladado(10, 12);
  trasladado(11, 1);
  trasladado(11, 11);
  fijo(12, 8);
  fijo(12, 25);

  const pascua = calcularDomingoPascua(year);
  agregar(sumarDias(pascua, -3)); // Jueves Santo
  agregar(sumarDias(pascua, -2)); // Viernes Santo
  agregar(sumarDias(pascua, 43)); // Ascensión
  agregar(sumarDias(pascua, 64)); // Corpus Christi
  agregar(sumarDias(pascua, 71)); // Sagrado Corazón

  const claves = new Set(
    fechas.map(
      (fecha) =>
        `${fecha.getUTCFullYear()}-${String(fecha.getUTCMonth() + 1).padStart(
          2,
          "0"
        )}-${String(fecha.getUTCDate()).padStart(2, "0")}`
    )
  );

  festivosPorAnio.set(year, claves);
  return claves;
};

const esFestivo = (fecha = new Date()) => {
  const { year, month, day } = partesFechaBogota(fecha);
  const clave = `${year}-${String(month).padStart(2, "0")}-${String(
    day
  ).padStart(2, "0")}`;

  return calcularFestivos(year).has(clave);
};

const esDiaDeServicio = (fecha = new Date()) => {
  const { year, month, day } = partesFechaBogota(fecha);
  const diaSemana = aFechaUtc(year, month, day).getUTCDay();

  return diaSemana === 0 || diaSemana === 5 || diaSemana === 6 || esFestivo(fecha);
};

module.exports = {
  MENSAJE_FUERA_DE_SERVICIO,
  calcularFestivos,
  esDiaDeServicio,
  esFestivo,
};
