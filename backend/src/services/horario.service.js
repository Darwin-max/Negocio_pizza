// Horario de atención de El Callejón y festivos colombianos.
// Abre viernes, sábado, domingo y festivos, de 5:00 p.m. a 11:30 p.m.
// Fuera de ese horario el bot envía un aviso y no procesa pedidos.

const ZONA_HORARIA = "America/Bogota";
const HORA_APERTURA = 17 * 60; // 5:00 p.m.
const HORA_CIERRE = 23 * 60 + 30; // 11:30 p.m.

const MENSAJE_FUERA_DE_SERVICIO =
  "🍕 Hoy no tenemos servicio.\n\n" +
  "Abrimos viernes, sábado, domingo y festivos de 5:00 p.m. a 11:30 p.m.\n\n" +
  "Te esperamos.";

const MENSAJE_ANTES_DE_ABRIR =
  "🕒 Todavía no hemos abierto.\n\n" +
  "Hoy atendemos de 5:00 p.m. a 11:30 p.m.\n\n" +
  "Te esperamos.";

const DIAS = [
  "domingo",
  "lunes",
  "martes",
  "miércoles",
  "jueves",
  "viernes",
  "sábado",
];

const MESES = [
  "enero",
  "febrero",
  "marzo",
  "abril",
  "mayo",
  "junio",
  "julio",
  "agosto",
  "septiembre",
  "octubre",
  "noviembre",
  "diciembre",
];

const formateadorBogota = new Intl.DateTimeFormat("en-CA", {
  timeZone: ZONA_HORARIA,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

const formateadorHoraBogota = new Intl.DateTimeFormat("en-GB", {
  timeZone: ZONA_HORARIA,
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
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

const minutosBogota = (fecha = new Date()) => {
  const partes = Object.fromEntries(
    formateadorHoraBogota
      .formatToParts(fecha)
      .filter((parte) => parte.type === "hour" || parte.type === "minute")
      .map((parte) => [parte.type, Number(parte.value)])
  );

  return partes.hour * 60 + (Number(partes.minute) || 0);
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

const claveFecha = (year, month, day) =>
  `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;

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
        claveFecha(
          fecha.getUTCFullYear(),
          fecha.getUTCMonth() + 1,
          fecha.getUTCDate()
        )
    )
  );

  festivosPorAnio.set(year, claves);
  return claves;
};

const esFestivoCalendario = (year, month, day) =>
  calcularFestivos(year).has(claveFecha(year, month, day));

const esFestivo = (fecha = new Date()) => {
  const { year, month, day } = partesFechaBogota(fecha);
  return esFestivoCalendario(year, month, day);
};

const esDiaDeServicioCalendario = (year, month, day) => {
  const diaSemana = aFechaUtc(year, month, day).getUTCDay();

  return (
    diaSemana === 0 ||
    diaSemana === 5 ||
    diaSemana === 6 ||
    esFestivoCalendario(year, month, day)
  );
};

const esDiaDeServicio = (fecha = new Date()) => {
  const { year, month, day } = partesFechaBogota(fecha);
  return esDiaDeServicioCalendario(year, month, day);
};

const estadoHorario = (fecha = new Date()) => {
  if (!esDiaDeServicio(fecha)) return "dia_cerrado";

  const minutos = minutosBogota(fecha);

  if (minutos < HORA_APERTURA) return "antes_de_abrir";
  if (minutos >= HORA_CIERRE) return "despues_de_cerrar";

  return "abierto";
};

const siguienteDiaDeServicio = (fecha = new Date()) => {
  const { year, month, day } = partesFechaBogota(fecha);
  let candidato = aFechaUtc(year, month, day);

  for (let i = 0; i < 8; i++) {
    candidato = sumarDias(candidato, 1);

    if (
      esDiaDeServicioCalendario(
        candidato.getUTCFullYear(),
        candidato.getUTCMonth() + 1,
        candidato.getUTCDate()
      )
    ) {
      return candidato;
    }
  }

  return null;
};

const describirFecha = (fecha) =>
  `${DIAS[fecha.getUTCDay()]} ${fecha.getUTCDate()} de ${
    MESES[fecha.getUTCMonth()]
  }`;

const construirMensajeDespuesDeCerrar = (fecha = new Date()) => {
  const siguiente = siguienteDiaDeServicio(fecha);
  const cuando = siguiente
    ? `el ${describirFecha(siguiente)}`
    : "el próximo día de servicio";

  return `🕒 Ya cerramos por hoy.\n\nAbrimos de nuevo ${cuando} a las 5:00 p.m.\n\nTe esperamos.`;
};

const mensajeFueraDeHorario = (fecha = new Date()) => {
  const estado = estadoHorario(fecha);

  if (estado === "abierto") return null;
  if (estado === "dia_cerrado") return MENSAJE_FUERA_DE_SERVICIO;
  if (estado === "antes_de_abrir") return MENSAJE_ANTES_DE_ABRIR;

  return construirMensajeDespuesDeCerrar(fecha);
};

module.exports = {
  MENSAJE_FUERA_DE_SERVICIO,
  MENSAJE_ANTES_DE_ABRIR,
  calcularFestivos,
  construirMensajeDespuesDeCerrar,
  esDiaDeServicio,
  esFestivo,
  estadoHorario,
  mensajeFueraDeHorario,
  siguienteDiaDeServicio,
};
