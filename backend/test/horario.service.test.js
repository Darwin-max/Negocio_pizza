const test = require("node:test");
const assert = require("node:assert/strict");
const {
  MENSAJE_FUERA_DE_SERVICIO,
  calcularFestivos,
  esDiaDeServicio,
  esFestivo,
  estadoHorario,
  mensajeFueraDeHorario,
} = require("../src/services/horario.service");

const fecha = (iso) => new Date(iso);

test("el aviso invita a volver en el horario de atención", () => {
  assert.match(MENSAJE_FUERA_DE_SERVICIO, /Hoy no tenemos servicio/);
  assert.match(
    MENSAJE_FUERA_DE_SERVICIO,
    /viernes, sábado, domingo y festivos/
  );
  assert.match(MENSAJE_FUERA_DE_SERVICIO, /5:00 p\.m\. a 11:30 p\.m\./);
});

test("cierra de lunes a jueves cuando no son festivos", () => {
  assert.equal(esDiaDeServicio(fecha("2026-12-07T15:00:00Z")), false); // lunes
  assert.equal(esDiaDeServicio(fecha("2026-12-09T15:00:00Z")), false); // miércoles
  assert.equal(esDiaDeServicio(fecha("2026-12-10T15:00:00Z")), false); // jueves
  assert.equal(esDiaDeServicio(fecha("2026-12-14T15:00:00Z")), false); // lunes
});

test("abre viernes, sábado y domingo", () => {
  assert.equal(esDiaDeServicio(fecha("2026-12-11T15:00:00Z")), true); // viernes
  assert.equal(esDiaDeServicio(fecha("2026-12-12T15:00:00Z")), true); // sábado
  assert.equal(esDiaDeServicio(fecha("2026-12-13T15:00:00Z")), true); // domingo
});

test("usa la fecha de Colombia y no la del servidor", () => {
  // 11 de diciembre, 11:59 p.m. en Colombia: todavía es jueves cerrado.
  assert.equal(esDiaDeServicio(fecha("2026-12-11T04:59:00Z")), false);
  // 12 de diciembre, 12:00 a.m. en Colombia: ya es sábado de servicio.
  assert.equal(esDiaDeServicio(fecha("2026-12-11T05:00:00Z")), true);
});

test("abre los 18 festivos colombianos aunque caigan entre semana", () => {
  const festivos2026 = [
    ["2026-01-01T15:00:00Z", "Año Nuevo"],
    ["2026-01-12T15:00:00Z", "Reyes Magos"],
    ["2026-03-23T15:00:00Z", "San José"],
    ["2026-04-02T15:00:00Z", "Jueves Santo"],
    ["2026-04-03T15:00:00Z", "Viernes Santo"],
    ["2026-05-18T15:00:00Z", "Ascensión"],
    ["2026-06-08T15:00:00Z", "Corpus Christi"],
    ["2026-06-15T15:00:00Z", "Sagrado Corazón"],
    ["2026-06-29T15:00:00Z", "San Pedro y San Pablo"],
    ["2026-07-20T15:00:00Z", "Independencia"],
    ["2026-08-07T15:00:00Z", "Batalla de Boyacá"],
    ["2026-08-17T15:00:00Z", "Asunción"],
    ["2026-10-12T15:00:00Z", "Día de la Raza"],
    ["2026-11-02T15:00:00Z", "Todos los Santos"],
    ["2026-11-16T15:00:00Z", "Independencia de Cartagena"],
    ["2026-12-08T15:00:00Z", "Inmaculada Concepción"],
    ["2026-12-25T15:00:00Z", "Navidad"],
  ];

  assert.equal(calcularFestivos(2026).size, 18);

  for (const [iso, nombre] of festivos2026) {
    assert.equal(esFestivo(fecha(iso)), true, `${nombre} debe ser festivo`);
    assert.equal(
      esDiaDeServicio(fecha(iso)),
      true,
      `${nombre} debe abrir el negocio`
    );
  }
});

test("no marca como festivo un día normal", () => {
  assert.equal(esFestivo(fecha("2026-11-09T15:00:00Z")), false); // lunes normal
  assert.equal(esFestivo(fecha("2026-12-10T15:00:00Z")), false); // jueves normal
});

test("calcula también los festivos de años siguientes", () => {
  assert.equal(calcularFestivos(2027).size, 18);
  assert.equal(esFestivo(fecha("2027-03-26T15:00:00Z")), true); // Viernes Santo
  assert.equal(esDiaDeServicio(fecha("2027-05-10T15:00:00Z")), true); // Ascensión (lunes)
  assert.equal(esDiaDeServicio(fecha("2027-01-18T15:00:00Z")), false); // lunes normal
});

test("avisa antes de abrir en un día de servicio", () => {
  const viernesAntes = fecha("2026-12-11T21:59:00Z"); // viernes 4:59 p.m.
  assert.equal(estadoHorario(viernesAntes), "antes_de_abrir");

  const mensaje = mensajeFueraDeHorario(viernesAntes);
  assert.match(mensaje, /Todavía no hemos abierto/);
  assert.match(mensaje, /Hoy atendemos de 5:00 p\.m\. a 11:30 p\.m\./);
});

test("permite pedir durante todo el horario de atención", () => {
  const viernesApertura = fecha("2026-12-11T22:00:00Z"); // viernes 5:00 p.m.
  assert.equal(estadoHorario(viernesApertura), "abierto");
  assert.equal(mensajeFueraDeHorario(viernesApertura), null);

  const viernesCierre = fecha("2026-12-12T04:29:00Z"); // viernes 11:29 p.m.
  assert.equal(estadoHorario(viernesCierre), "abierto");
  assert.equal(mensajeFueraDeHorario(viernesCierre), null);
});

test("avisa después de cerrar e indica el próximo día de servicio", () => {
  const viernesCerrado = fecha("2026-12-12T04:30:00Z"); // viernes 11:30 p.m.
  assert.equal(estadoHorario(viernesCerrado), "despues_de_cerrar");

  const mensaje = mensajeFueraDeHorario(viernesCerrado);
  assert.match(mensaje, /Ya cerramos por hoy/);
  assert.match(mensaje, /sábado 12 de diciembre/);
  assert.match(mensaje, /5:00 p\.m\./);
});

test("después del domingo calcula el próximo viernes", () => {
  const domingoNoche = fecha("2026-12-14T04:45:00Z"); // domingo 11:45 p.m.
  assert.equal(estadoHorario(domingoNoche), "despues_de_cerrar");
  assert.match(
    mensajeFueraDeHorario(domingoNoche),
    /viernes 18 de diciembre/
  );
});

test("los festivos también tienen aviso antes de abrir y horario normal", () => {
  const festivoManana = fecha("2026-12-08T15:00:00Z"); // martes festivo 10 a.m.
  assert.equal(estadoHorario(festivoManana), "antes_de_abrir");
  assert.match(
    mensajeFueraDeHorario(festivoManana),
    /Todavía no hemos abierto/
  );

  const festivoNoche = fecha("2026-12-08T23:00:00Z"); // martes festivo 6 p.m.
  assert.equal(estadoHorario(festivoNoche), "abierto");
  assert.equal(mensajeFueraDeHorario(festivoNoche), null);
});

test("un día cerrado mantiene el aviso de no servicio a cualquier hora", () => {
  const juevesManana = fecha("2026-12-10T15:00:00Z");
  const juevesNoche = fecha("2026-12-10T23:00:00Z");

  for (const instante of [juevesManana, juevesNoche]) {
    assert.equal(estadoHorario(instante), "dia_cerrado");
    assert.match(mensajeFueraDeHorario(instante), /Hoy no tenemos servicio/);
  }
});
