const test = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const {
  respuestaAutomatica,
  prepararMenuParaIA,
  procesarConversacion,
} = require("../src/services/whatsapp-bot");
const { validarFirmaWebhook } = require("../src/services/whatsapp.service");

test("valida la firma HMAC de Meta y rechaza firmas inválidas", () => {
  const body = Buffer.from('{"object":"whatsapp_business_account"}');
  const secret = "app-secret-for-test";
  const signature = `sha256=${crypto
    .createHmac("sha256", secret)
    .update(body)
    .digest("hex")}`;

  assert.equal(validarFirmaWebhook(body, signature, secret), true);
  assert.equal(validarFirmaWebhook(body, "sha256=invalid", secret), false);
  assert.equal(validarFirmaWebhook(body, signature, "wrong-secret"), false);
});

const pizzas = [
  {
    id: 1,
    nombre: "Margarita",
    descripcion: "Tomate y mozzarella",
    precio: 28000,
    stock: 4,
    activo: true,
  },
  {
    id: 2,
    nombre: "Hawaiana",
    descripcion: "Jamón y piña",
    precio: 31000,
    stock: 0,
    activo: true,
  },
  {
    id: 3,
    nombre: "Pepperoni",
    descripcion: "Mozzarella y pepperoni",
    precio: 32000,
    stock: 8,
    activo: true,
  },
  {
    id: 4,
    nombre: "Especial",
    descripcion: "No disponible al público",
    precio: 35000,
    stock: 5,
    activo: false,
  },
  {
    id: 5,
    nombre: "BBQ Pollo",
    descripcion: "Pollo y salsa BBQ",
    precio: 36000,
    stock: 3,
    activo: true,
  },
];

test("responde la disponibilidad y precio desde el inventario", () => {
  const reply = respuestaAutomatica("¿Tienen margarita?", pizzas);

  assert.match(reply, /Sí tenemos Margarita/);
  assert.match(reply, /\$28\.000/);
});

test("reconoce una parte distintiva del nombre de la pizza", () => {
  const reply = respuestaAutomatica("¿Tienen la BBQ?", pizzas);

  assert.match(reply, /Sí tenemos BBQ Pollo/);
});

test("indica que una pizza agotada no está disponible y ofrece alternativas", () => {
  const reply = respuestaAutomatica("Hay hawaiana", pizzas);

  assert.match(reply, /Hawaiana no está disponible/);
  assert.match(reply, /Margarita/);
  assert.match(reply, /Pepperoni/);
  assert.doesNotMatch(reply, /Especial/);
});

test("el menú incluye solo productos activos con stock", () => {
  const reply = respuestaAutomatica("menú", pizzas);

  assert.match(reply, /Margarita/);
  assert.match(reply, /Pepperoni/);
  assert.doesNotMatch(reply, /Hawaiana/);
  assert.doesNotMatch(reply, /Especial/);
});

test("el menú y los pedidos incluyen productos de otras categorías", () => {
  const productos = [
    ...pizzas,
    {
      id: 6,
      nombre: "Hamburguesa clásica",
      categoria: "Hamburguesas",
      descripcion: "Carne, queso y vegetales",
      precio: 18000,
      stock: 5,
      activo: true,
    },
    {
      id: 7,
      nombre: "Granizado de fresa",
      categoria: "Granizados",
      descripcion: "Fresa",
      precio: 8000,
      stock: 3,
      activo: true,
    },
    {
      id: 8,
      nombre: "Combo familiar",
      categoria: "Combos",
      descripcion: "Pizza, papas y bebida",
      precio: 45000,
      stock: 2,
      activo: true,
    },
  ];

  const menu = respuestaAutomatica("menú", productos);
  assert.match(menu, /\*🍔 Hamburguesas\*/);
  assert.match(menu, /4\. Hamburguesa clásica — \*\$18\.000\*/);
  assert.match(menu, /5\. Granizado de fresa — \*\$8\.000\*/);
  assert.match(menu, /\*🥡 Combos\*/);
  assert.match(menu, /6\. Combo familiar — \*\$45\.000\*/);
  assert.match(menu, /WHATSAPP_MENU_URL|darwin-max\.github\.io/);
  assert.equal(prepararMenuParaIA(productos)[5].categoria, "Hamburguesas");

  const pedido = procesarConversacion("Quiero 2 combos familiares", productos);
  assert.deepEqual(pedido.pedido.items, [{ pizza_id: 8, cantidad: 2 }]);
  assert.match(pedido.respuesta, /2 × 🥡 \*Combo familiar\* — \*\$90\.000\*/);
  assert.match(pedido.respuesta, /\*Subtotal:\* \*\$90\.000\*/);
  assert.match(pedido.respuesta, /\*CONFIRMAR PEDIDO\*/);
});

test("acepta números del menú con cantidades para pedir por WhatsApp", () => {
  const resultado = procesarConversacion("2 x 2, 3", pizzas);

  assert.equal(resultado.accion, "guardar");
  assert.deepEqual(resultado.pedido.items, [
    { pizza_id: 3, cantidad: 2 },
    { pizza_id: 5, cantidad: 1 },
  ]);
  assert.match(resultado.respuesta, /2 × 🍕 \*Pepperoni\* — \*\$64\.000\*/);
  assert.match(resultado.respuesta, /1 × 🍕 \*BBQ Pollo\* — \*\$36\.000\*/);
});

test("rechaza números de producto que no existen en el menú disponible", () => {
  const resultado = procesarConversacion("99", pizzas);

  assert.equal(resultado.accion, "ninguna");
  assert.match(resultado.respuesta, /No encontré ese número/);
});

test("prepara para Gemini datos de disponibilidad sin revelar cantidades de stock", () => {
  const menu = prepararMenuParaIA(pizzas);

  assert.deepEqual(menu[0], {
    nombre: "Margarita",
    categoria: "Pizzas",
    descripcion: "Tomate y mozzarella",
    precio: "$28.000",
    disponible: true,
  });
  assert.equal("stock" in menu[0], false);
  assert.equal(menu[1].disponible, false);
  assert.equal(menu[3].disponible, false);
});

test("reconoce un saludo y ofrece opciones disponibles sin volcar el menú", () => {
  const reply = respuestaAutomatica("¡Hola!", pizzas);

  assert.match(reply, /Soy el asistente de El Callejón/);
  assert.match(reply, /Margarita/);
  assert.match(reply, /Pepperoni/);
  assert.match(reply, /menú/);
  assert.doesNotMatch(reply, /Hawaiana/);
  assert.doesNotMatch(reply, /Especial/);
});

test("responde métodos de pago, domicilio, salsa, presentaciones y redes", () => {
  const pagos = respuestaAutomatica("¿Qué métodos de pago aceptan?", pizzas);
  assert.match(pagos, /Efectivo/);
  assert.match(pagos, /Bancolombia/);
  assert.match(pagos, /28790353325/);
  assert.doesNotMatch(pagos, /Nequi/);

  const nequi = respuestaAutomatica("¿Aceptan Nequi?", pizzas);
  assert.match(nequi, /Ya no recibimos pagos por Nequi/);
  assert.match(nequi, /Bancolombia/);

  assert.match(
    respuestaAutomatica("¿Cuánto cuesta el domicilio?", pizzas),
    /gratis.*La Inmaculada fase 1 y fase 2/
  );
  assert.match(
    respuestaAutomatica("¿Puedo pedir más salsa?", pizzas),
    /tienen costo/
  );
  assert.match(
    respuestaAutomatica("¿Cuántos pedazos trae la pizza familiar?", pizzas),
    /6 pedazos/
  );

  const redes = respuestaAutomatica("¿Cuáles son sus redes?", pizzas);
  assert.match(redes, /instagram\.com\/elcallejon_n4496/);
  assert.match(redes, /facebook\.com\/profile\.php\?id=61595493282153/);
});

test("arma un borrador con cantidades de varios productos y calcula el subtotal", () => {
  const resultado = procesarConversacion("Quiero 2 Margarita y una Pepperoni", pizzas);

  assert.equal(resultado.accion, "guardar");
  assert.deepEqual(resultado.pedido.items, [
    { pizza_id: 1, cantidad: 2 },
    { pizza_id: 3, cantidad: 1 },
  ]);
  assert.match(resultado.respuesta, /\*Subtotal:\* \*\$88\.000\*/);
  assert.match(resultado.respuesta, /domicilio es gratis en La Inmaculada/);
  assert.match(resultado.respuesta, /salsas adicionales tienen costo/);
});

test("agrega productos en mensajes separados y registra salsa/pago como solicitudes", () => {
  const primero = procesarConversacion("2 Margarita", pizzas);
  const segundo = procesarConversacion(
    "Agrega una Pepperoni, una salsa extra y pago por Bancolombia",
    pizzas,
    primero.pedido
  );

  assert.equal(segundo.accion, "guardar");
  assert.equal(segundo.pedido.items.length, 2);
  assert.equal(segundo.pedido.metodo_pago, "Transferencia Bancolombia");
  assert.match(segundo.pedido.notas.join(" "), /Salsa adicional solicitada/);
  assert.match(
    segundo.respuesta,
    /Transferencia Bancolombia \(ahorros 28790353325\)/
  );
  assert.match(segundo.respuesta, /2 × 🍕 \*Margarita\*/);
  assert.match(segundo.respuesta, /1 × 🍕 \*Pepperoni\*/);
});

test("guarda el pedido solo cuando el cliente lo confirma", () => {
  const borrador = procesarConversacion("una Margarita", pizzas);
  const pago = procesarConversacion("Bancolombia", pizzas, borrador.pedido);
  const direccion = procesarConversacion(
    "Mi dirección es calle 12 # 34-56",
    pizzas,
    pago.pedido
  );
  const confirmado = procesarConversacion(
    "confirmar pedido",
    pizzas,
    direccion.pedido
  );

  assert.equal(confirmado.accion, "confirmar");
  assert.equal(confirmado.datosPedido.metodo_pago, "Transferencia Bancolombia");
  assert.equal(confirmado.datosPedido.direccion, "calle 12 # 34-56");
  assert.deepEqual(confirmado.datosPedido.pizzas, [
    { pizza_id: 1, cantidad: 1 },
  ]);
});

test("pide la dirección de entrega antes de confirmar el pedido", () => {
  const borrador = procesarConversacion("una Margarita", pizzas);
  const pago = procesarConversacion("Bancolombia", pizzas, borrador.pedido);
  const intento = procesarConversacion(
    "confirmar pedido",
    pizzas,
    pago.pedido
  );

  assert.equal(intento.accion, "guardar");
  assert.match(intento.respuesta, /dirección de entrega/);
  assert.match(intento.respuesta, /La Inmaculada fase 1 y fase 2/);

  const direccion = procesarConversacion(
    "Mi dirección es La Inmaculada fase 1",
    pizzas,
    intento.pedido
  );
  const confirmado = procesarConversacion(
    "confirmar pedido",
    pizzas,
    direccion.pedido
  );

  assert.equal(confirmado.accion, "confirmar");
  assert.equal(confirmado.datosPedido.direccion, "La Inmaculada fase 1");
});

test("captura una dirección escrita sin formato de calle", () => {
  const borrador = procesarConversacion("una Margarita", pizzas);
  const pago = procesarConversacion("Bancolombia", pizzas, borrador.pedido);
  const intento = procesarConversacion(
    "confirmar pedido",
    pizzas,
    pago.pedido
  );

  const direccion = procesarConversacion(
    "La Inmaculada fase 2, torre 4 apto 201",
    pizzas,
    intento.pedido
  );

  assert.equal(direccion.accion, "guardar");
  assert.equal(
    direccion.pedido.direccion,
    "La Inmaculada fase 2, torre 4 apto 201"
  );
  assert.equal(direccion.pedido.esperando_direccion, false);
  assert.match(direccion.respuesta, /CONFIRMAR PEDIDO/);

  const confirmado = procesarConversacion(
    "confirmar pedido",
    pizzas,
    direccion.pedido
  );
  assert.equal(confirmado.accion, "confirmar");
  assert.equal(
    confirmado.datosPedido.direccion,
    "La Inmaculada fase 2, torre 4 apto 201"
  );
});

test("pregunta y guarda la dirección cuando el cliente pide domicilio", () => {
  const solicitud = procesarConversacion("¿Hacen domicilio?", pizzas);

  assert.equal(solicitud.accion, "guardar");
  assert.equal(solicitud.pedido.esperando_direccion, true);
  assert.match(solicitud.respuesta, /dirección de entrega/);
  assert.match(solicitud.respuesta, /La Inmaculada fase 1 y fase 2/);

  const direccion = procesarConversacion(
    "La Inmaculada fase 1",
    pizzas,
    solicitud.pedido
  );

  assert.equal(direccion.accion, "guardar");
  assert.equal(direccion.pedido.direccion, "La Inmaculada fase 1");
  assert.equal(direccion.pedido.esperando_direccion, false);
  assert.match(
    direccion.respuesta,
    /dirección de entrega en \*La Inmaculada fase 1\*/
  );
});

test("no confunde el método de pago con la dirección", () => {
  const solicitud = procesarConversacion("domicilio", pizzas);
  const pago = procesarConversacion("efectivo", pizzas, solicitud.pedido);

  assert.equal(pago.pedido.direccion, null);
  assert.equal(pago.pedido.esperando_direccion, true);
  assert.equal(pago.pedido.metodo_pago, "Efectivo");
  assert.match(pago.respuesta, /dirección de entrega/);
});

test("solicita método de pago antes de aceptar la confirmación del pedido", () => {
  const borrador = procesarConversacion("1", pizzas);
  const intentoConfirmar = procesarConversacion(
    "confirmar pedido",
    pizzas,
    borrador.pedido
  );

  assert.equal(intentoConfirmar.accion, "guardar");
  assert.match(intentoConfirmar.respuesta, /Efectivo/);
  assert.match(intentoConfirmar.respuesta, /Transferencia a Bancolombia/);
  assert.match(intentoConfirmar.respuesta, /28790353325/);
  assert.match(intentoConfirmar.respuesta, /CONFIRMAR PEDIDO/);
});

test("permite descartar el borrador antes de registrarlo", () => {
  const borrador = procesarConversacion("una Margarita", pizzas);
  const cancelado = procesarConversacion(
    "cancelar pedido",
    pizzas,
    borrador.pedido
  );

  assert.equal(cancelado.accion, "cancelar");
  assert.match(cancelado.respuesta, /Descarté el borrador/);
});

test("una consulta de disponibilidad no agrega el producto al borrador", () => {
  const borrador = procesarConversacion("una Margarita", pizzas);
  const consulta = procesarConversacion(
    "¿Tienen Pepperoni?",
    pizzas,
    borrador.pedido
  );

  assert.equal(consulta.accion, "guardar");
  assert.deepEqual(consulta.pedido.items, [
    { pizza_id: 1, cantidad: 1 },
  ]);
  assert.match(consulta.respuesta, /Sí tenemos Pepperoni/);
});

test("una pregunta sobre ingredientes no agrega automáticamente la pizza", () => {
  const respuesta = procesarConversacion("¿Qué trae Margarita?", pizzas);

  assert.equal(respuesta.accion, "ninguna");
  assert.equal(respuesta.pedido, null);
  assert.match(respuesta.respuesta, /Tomate y mozzarella/);
});

test("recomienda opciones disponibles y evita agotados o inactivos", () => {
  const reply = respuestaAutomatica("¿Qué me recomiendas?", pizzas);

  assert.match(reply, /Te ayudo a elegir/);
  assert.match(reply, /Margarita/);
  assert.match(reply, /Pepperoni/);
  assert.match(reply, /BBQ Pollo/);
  assert.doesNotMatch(reply, /Hawaiana/);
  assert.doesNotMatch(reply, /Especial/);
});

test("responde con naturalidad a agradecimientos, despedidas e identidad", () => {
  assert.match(respuestaAutomatica("Muchas gracias", pizzas), /Con gusto/);
  assert.match(
    respuestaAutomatica("Hasta luego", pizzas),
    /Gracias por escribirnos/
  );
  assert.match(
    respuestaAutomatica("¿Eres un bot?", pizzas),
    /asistente virtual/
  );
  assert.match(
    respuestaAutomatica("Quiero hablar con un asesor", pizzas),
    /el equipo te responde/
  );
});

test("permite quitar productos del borrador y lo descarta si queda vacío", () => {
  const borrador = procesarConversacion(
    "2 Margarita y una Pepperoni",
    pizzas
  );
  const parcial = procesarConversacion(
    "quita una Margarita",
    pizzas,
    borrador.pedido
  );

  assert.equal(parcial.accion, "guardar");
  assert.deepEqual(parcial.pedido.items, [
    { pizza_id: 1, cantidad: 1 },
    { pizza_id: 3, cantidad: 1 },
  ]);

  const vacio = procesarConversacion(
    "quita una Margarita y quita una Pepperoni",
    pizzas,
    parcial.pedido
  );

  assert.equal(vacio.accion, "cancelar");
  assert.match(vacio.respuesta, /pedido quedó vacío/);
});

test("muestra el resumen del borrador cuando el cliente lo pide", () => {
  const borrador = procesarConversacion("2 Margarita", pizzas);
  const resumen = procesarConversacion("resumen", pizzas, borrador.pedido);

  assert.equal(resumen.accion, "guardar");
  assert.match(resumen.respuesta, /Tu pedido hasta ahora/);
  assert.match(resumen.respuesta, /2 × 🍕 \*Margarita\*/);
  assert.match(resumen.respuesta, /\$56\.000/);
  assert.match(resumen.respuesta, /CONFIRMAR PEDIDO/);
});

test("responde horario, promociones y ubicación sin inventar la dirección", () => {
  const horario = respuestaAutomatica("¿A qué hora abren?", pizzas);
  assert.match(horario, /viernes, sábado, domingo y festivos/);
  assert.match(horario, /5:00 p\.m\. a 11:30 p\.m\./);

  assert.match(
    respuestaAutomatica("¿Cuánto demora mi pedido?", pizzas),
    /confirma el equipo/
  );

  assert.match(
    respuestaAutomatica("¿Tienen promociones?", pizzas),
    /promociones y combos vigentes.*página/
  );

  assert.match(
    respuestaAutomatica("¿Dónde queda el local?", pizzas),
    /No tengo la dirección del local confirmada/
  );
});

test("no convierte preguntas frecuentes en solicitudes del pedido", () => {
  const domicilio = procesarConversacion("¿Cuánto cuesta el domicilio?", pizzas);
  assert.equal(domicilio.accion, "guardar");
  assert.deepEqual(domicilio.pedido.items, []);
  assert.deepEqual(domicilio.pedido.notas, []);
  assert.equal(domicilio.pedido.direccion, null);
  assert.equal(domicilio.pedido.esperando_direccion, true);

  const salsa = procesarConversacion("¿Puedo pedir más salsa?", pizzas);
  assert.equal(salsa.accion, "ninguna");
  assert.equal(salsa.pedido, null);

  const pago = procesarConversacion("¿Aceptan Nequi?", pizzas);
  assert.equal(pago.accion, "ninguna");
  assert.equal(pago.pedido, null);
});

test("conserva el método de pago indicado antes de elegir productos", () => {
  const pago = procesarConversacion("Bancolombia", pizzas);

  assert.equal(pago.accion, "guardar");
  assert.equal(pago.pedido.metodo_pago, "Transferencia Bancolombia");

  const pedido = procesarConversacion("una Margarita", pizzas, pago.pedido);
  assert.equal(pedido.accion, "guardar");
  assert.equal(pedido.pedido.metodo_pago, "Transferencia Bancolombia");
  assert.match(pedido.respuesta, /Bancolombia \(ahorros 28790353325\)/);
});

test("guarda la dirección aunque el cliente no mencione la palabra domicilio", () => {
  const resultado = procesarConversacion(
    "Mi dirección es calle 12 # 34-56",
    pizzas
  );

  assert.equal(resultado.accion, "guardar");
  assert.equal(resultado.pedido.direccion, "calle 12 # 34-56");
  assert.match(resultado.respuesta, /domicilio en \*calle 12/);
});

test("registra una solicitud de salsa aunque todavía no haya productos", () => {
  const resultado = procesarConversacion("Quiero salsa extra", pizzas);

  assert.equal(resultado.accion, "guardar");
  assert.match(resultado.pedido.notas.join(" "), /Salsa adicional/);
  assert.match(resultado.respuesta, /tienen costo|el equipo confirma el valor/i);
});

const pizzasConPresentaciones = [
  {
    id: 1,
    nombre: "Hawaiana familiar",
    descripcion: "Queso mozzarella, piña en cubos y jamón ahumado",
    precio: 30000,
    stock: 10,
    activo: true,
  },
  {
    id: 2,
    nombre: "Hawaiana personal",
    descripcion: "Queso mozzarella, piña en cubos y jamón ahumado",
    precio: 10000,
    stock: 10,
    activo: true,
  },
  {
    id: 3,
    nombre: "Pepperoni familiar",
    descripcion: "Queso mozzarella, pepperoni y albahaca",
    precio: 35000,
    stock: 10,
    activo: true,
  },
  {
    id: 4,
    nombre: "Pepperoni personal",
    descripcion: "Queso mozzarella, pepperoni y albahaca",
    precio: 12000,
    stock: 10,
    activo: true,
  },
];

test("distingue la presentación personal al armar el pedido", () => {
  const resultado = procesarConversacion(
    "una hawaiana personal",
    pizzasConPresentaciones
  );

  assert.equal(resultado.accion, "guardar");
  assert.deepEqual(resultado.pedido.items, [{ pizza_id: 2, cantidad: 1 }]);
  assert.match(resultado.respuesta, /Hawaiana personal/);
  assert.match(resultado.respuesta, /\$10\.000/);
});

test("toma la presentación familiar por defecto si no se especifica", () => {
  const resultado = procesarConversacion(
    "dos hawaianas",
    pizzasConPresentaciones
  );

  assert.deepEqual(resultado.pedido.items, [{ pizza_id: 1, cantidad: 2 }]);
  assert.match(resultado.respuesta, /Hawaiana familiar/);
});

test("respeta el tamaño de cada producto en un pedido combinado", () => {
  const resultado = procesarConversacion(
    "una hawaiana personal y una pepperoni familiar",
    pizzasConPresentaciones
  );

  const items = [...resultado.pedido.items].sort(
    (a, b) => a.pizza_id - b.pizza_id
  );
  assert.deepEqual(items, [
    { pizza_id: 2, cantidad: 1 },
    { pizza_id: 3, cantidad: 1 },
  ]);
});

test("no aplica el tamaño de un producto al siguiente", () => {
  const resultado = procesarConversacion(
    "hawaiana personal y pepperoni",
    pizzasConPresentaciones
  );

  const items = [...resultado.pedido.items].sort(
    (a, b) => a.pizza_id - b.pizza_id
  );
  assert.deepEqual(items, [
    { pizza_id: 2, cantidad: 1 },
    { pizza_id: 3, cantidad: 1 },
  ]);
});

test("no agrega todas las presentaciones cuando solo dicen personal", () => {
  const resultado = procesarConversacion("personal", pizzasConPresentaciones);

  assert.equal(resultado.accion, "ninguna");
  assert.equal(resultado.pedido, null);
  assert.match(resultado.respuesta, /Presentaciones/);
  assert.match(resultado.respuesta, /familiar.*personal/);
});

test("responde la disponibilidad de una presentación concreta", () => {
  const reply = respuestaAutomatica(
    "¿Tienen hawaiana personal?",
    pizzasConPresentaciones
  );

  assert.match(reply, /Hawaiana personal/);
  assert.match(reply, /\$10\.000/);
});
