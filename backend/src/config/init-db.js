const pool = require("./database");
const bcrypt = require("bcryptjs");

/**
 * Crea todas las tablas si no existen y siembra el admin por defecto.
 * Se ejecuta al arrancar el servidor — seguro de correr múltiples veces (IF NOT EXISTS).
 */
async function initDb() {
  const client = await pool.connect();
  try {
    await client.query(`
      CREATE TABLE IF NOT EXISTS pizzas (
        id SERIAL PRIMARY KEY,
        nombre VARCHAR(150) NOT NULL,
        descripcion TEXT NOT NULL,
        precio DECIMAL(10, 2) NOT NULL CHECK (precio >= 0),
        stock INTEGER NOT NULL DEFAULT 0 CHECK (stock >= 0),
        imagen_url TEXT,
        categoria VARCHAR(80) NOT NULL DEFAULT 'Pizzas',
        activo BOOLEAN NOT NULL DEFAULT TRUE,
        created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
      );
    `);

    await client.query(`
      ALTER TABLE pizzas
      ADD COLUMN IF NOT EXISTS categoria VARCHAR(80) NOT NULL DEFAULT 'Pizzas';
    `);

    await client.query(`
      CREATE TABLE IF NOT EXISTS pedidos (
        id SERIAL PRIMARY KEY,
        estado VARCHAR(30) NOT NULL DEFAULT 'PENDIENTE_PAGO',
        total NUMERIC(12, 2) NOT NULL DEFAULT 0,
        pago_confirmado BOOLEAN NOT NULL DEFAULT FALSE,
        stock_descontado BOOLEAN NOT NULL DEFAULT FALSE,
        codigo_confirmacion VARCHAR(20) UNIQUE,
        codigo_usado BOOLEAN NOT NULL DEFAULT FALSE,
        telefono_whatsapp TEXT,
        metodo_pago TEXT,
        direccion TEXT,
        notas TEXT,
        created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
      );
    `);

    await client.query(`
      ALTER TABLE pedidos
      ADD COLUMN IF NOT EXISTS telefono_whatsapp TEXT,
      ADD COLUMN IF NOT EXISTS metodo_pago TEXT,
      ADD COLUMN IF NOT EXISTS direccion TEXT,
      ADD COLUMN IF NOT EXISTS notas TEXT,
      ADD COLUMN IF NOT EXISTS stock_descontado BOOLEAN NOT NULL DEFAULT FALSE;
    `);

    // Los pedidos pagados antes de existir stock_descontado ya descontaron stock.
    await client.query(`
      UPDATE pedidos
      SET stock_descontado = TRUE
      WHERE pago_confirmado = TRUE
        AND estado <> 'CANCELADO'
        AND stock_descontado = FALSE;
    `);

    // Unifica el estado antiguo PAGADO con el estado actual PAGO_CONFIRMADO.
    await client.query(`
      UPDATE pedidos
      SET estado = 'PAGO_CONFIRMADO'
      WHERE estado = 'PAGADO'
        AND pago_confirmado = TRUE;
    `);

    await client.query(`
      CREATE TABLE IF NOT EXISTS detalle_pedidos (
        id SERIAL PRIMARY KEY,
        pedido_id INTEGER NOT NULL,
        pizza_id INTEGER NOT NULL,
        cantidad INTEGER NOT NULL,
        precio_unitario NUMERIC(12, 2) NOT NULL,
        subtotal NUMERIC(12, 2) NOT NULL,
        created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
        CONSTRAINT fk_detalle_pedido FOREIGN KEY (pedido_id) REFERENCES pedidos(id) ON DELETE CASCADE,
        CONSTRAINT fk_detalle_pizza FOREIGN KEY (pizza_id) REFERENCES pizzas(id)
      );
    `);

    await client.query(`
      CREATE TABLE IF NOT EXISTS administradores (
        id SERIAL PRIMARY KEY,
        usuario VARCHAR(80) NOT NULL UNIQUE,
        password_hash TEXT NOT NULL,
        activo BOOLEAN NOT NULL DEFAULT TRUE,
        created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
      );
    `);

    await client.query(`
      CREATE TABLE IF NOT EXISTS imagenes (
        id SERIAL PRIMARY KEY,
        datos BYTEA NOT NULL,
        mime_type VARCHAR(80) NOT NULL,
        tamano INTEGER NOT NULL CHECK (tamano > 0),
        created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
      );
    `);

    await client.query(`
      CREATE TABLE IF NOT EXISTS configuracion (
        clave VARCHAR(80) PRIMARY KEY,
        valor TEXT,
        updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
      );
    `);

    await client.query(`
      CREATE TABLE IF NOT EXISTS whatsapp_mensajes_procesados (
        mensaje_id TEXT PRIMARY KEY,
        estado VARCHAR(20) NOT NULL,
        updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
      );
    `);

    await client.query(`
      CREATE TABLE IF NOT EXISTS whatsapp_conversaciones (
        telefono TEXT PRIMARY KEY,
        pedido JSONB,
        historial JSONB NOT NULL DEFAULT '[]'::jsonb,
        updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
      );
    `);

    // Compatibilidad con instalaciones que ya tenían la tabla sin historial.
    await client.query(`
      ALTER TABLE whatsapp_conversaciones
      ADD COLUMN IF NOT EXISTS historial JSONB NOT NULL DEFAULT '[]'::jsonb;
    `);

    await client.query(`
      ALTER TABLE whatsapp_conversaciones
      ALTER COLUMN pedido DROP NOT NULL;
    `);

    await client.query(`
      DELETE FROM whatsapp_conversaciones
      WHERE updated_at <= CURRENT_TIMESTAMP - INTERVAL '24 hours';
    `);

    // Admin por defecto: usuario=admin, password=admin123
    const existingAdmin = await client.query(
      "SELECT 1 FROM administradores WHERE usuario = $1",
      ["admin"]
    );

    if (existingAdmin.rowCount === 0) {
      const adminPassword =
        process.env.ADMIN_PASSWORD ||
        (process.env.NODE_ENV === "production" ? null : "admin123");

      if (!adminPassword) {
        throw new Error("Define ADMIN_PASSWORD para crear el administrador inicial");
      }

      const passwordHash = await bcrypt.hash(adminPassword, 10);
      await client.query(
        `
        INSERT INTO administradores (usuario, password_hash)
        VALUES ('admin', $1)
        ON CONFLICT (usuario) DO NOTHING;
      `,
        [passwordHash]
      );
    }

    // Pizzas de ejemplo si la tabla está vacía
    await client.query(`
      INSERT INTO pizzas (nombre, descripcion, precio, stock, imagen_url)
      SELECT * FROM (VALUES
        ('Margarita',    'Salsa de tomate, mozzarella fresca, albahaca y aceite de oliva.', 28000, 50, 'https://cdn.phototourl.com/free/2026-09-07-b35015f9-5802-479a-b957-88c23d3bc54c.jpg'),
        ('Pepperoni',    'Mozzarella, salsa de tomate y pepperoni crujiente.',               32000, 50, 'https://cdn.phototourl.com/free/2026-09-07-ff80d755-69e0-41a5-a05d-957b953a4062.jpg'),
        ('Hawaiana',     'Jamón, piña, mozzarella y salsa de tomate.',                      31000, 50, 'https://cdn.phototourl.com/free/2026-09-07-54037523-01a1-4be0-9fdc-d88c19de9634.jpg'),
        ('Cuatro quesos','Mozzarella, parmesano, gorgonzola y queso crema.',                34000, 50, 'https://cdn.phototourl.com/free/2026-09-07-ed05b62a-9488-42e5-9e1e-bde937888be4.jpg'),
        ('BBQ Pollo',    'Pollo, salsa BBQ, cebolla morada y mozzarella.',                  36000, 50, 'https://cdn.phototourl.com/free/2026-09-07-ab0433f0-a92a-4bd1-8a95-be575dfdb712.jpg')
      ) AS v(nombre, descripcion, precio, stock, imagen_url)
      WHERE NOT EXISTS (SELECT 1 FROM pizzas LIMIT 1);
    `);

    // Migración de una sola vez: presentaciones familiar y personal de la carta.
    await aplicarMenuConPresentaciones(client);

    console.log("Base de datos inicializada correctamente");
  } catch (err) {
    console.error("Error al inicializar la base de datos:", err);
    throw err;
  } finally {
    client.release();
  }
}

async function aplicarMenuConPresentaciones(client) {
  const marca = "menu_presentaciones_pizzas_v1";
  const yaAplicado = await client.query(
    "SELECT 1 FROM configuracion WHERE clave = $1",
    [marca]
  );

  if (yaAplicado.rowCount > 0) return;

  const renombres = [
    ["Hawaiana", "Hawaiana familiar"],
    ["Pepperoni", "Pepperoni familiar"],
    ["Pizza mexicana", "Mexicana familiar"],
    ["Mexicana", "Mexicana familiar"],
    ["De la casa", "De la casa familiar"],
    ["Pizza champiñones", "Champiñón y pollo familiar"],
    ["Champiñón y pollo", "Champiñón y pollo familiar"],
  ];

  for (const [anterior, nuevo] of renombres) {
    await client.query(
      `UPDATE pizzas
       SET nombre = $1::varchar, updated_at = CURRENT_TIMESTAMP
       WHERE nombre = $2::varchar
         AND NOT EXISTS (SELECT 1 FROM pizzas WHERE nombre = $1::varchar)`,
      [nuevo, anterior]
    );
  }

  const pizzasFamiliar = [
    {
      nombre: "Hawaiana familiar",
      descripcion: "Queso mozzarella, piña en cubos y jamón ahumado",
      precio: 30000,
    },
    {
      nombre: "Champiñón y pollo familiar",
      descripcion:
        "Queso mozzarella, champiñones frescos laminados y pollo.",
      precio: 35000,
    },
    {
      nombre: "Mexicana familiar",
      descripcion:
        "Queso mozzarella, carne molida sazonada, frijol, pimentón de colores y jalapeño en rodajas.",
      precio: 40000,
    },
    {
      nombre: "Pepperoni familiar",
      descripcion: "Queso mozzarella, pepperoni y albahaca",
      precio: 35000,
    },
    {
      nombre: "De la casa familiar",
      descripcion:
        "Queso mozzarella, carne, chorizo artesanal, cebolla caramelizada y huevo de codorniz",
      precio: 40000,
    },
  ];

  // Crea las familiares que falten y alinea sus precios con la carta física.
  for (const pizza of pizzasFamiliar) {
    await client.query(
      `INSERT INTO pizzas (nombre, descripcion, precio, stock, categoria, activo)
       SELECT $1::varchar, $2::text, $3::numeric, 20, 'Pizzas', TRUE
       WHERE NOT EXISTS (SELECT 1 FROM pizzas WHERE nombre = $1::varchar)`,
      [pizza.nombre, pizza.descripcion, pizza.precio]
    );

    await client.query(
      `UPDATE pizzas
       SET precio = $1::numeric, updated_at = CURRENT_TIMESTAMP
       WHERE nombre = $2::varchar`,
      [pizza.precio, pizza.nombre]
    );
  }

  await client.query(
    `UPDATE pizzas
     SET descripcion = 'Queso mozzarella, champiñones frescos laminados y pollo.',
         updated_at = CURRENT_TIMESTAMP
     WHERE nombre = 'Champiñón y pollo familiar'
       AND descripcion NOT ILIKE '%pollo%'`
  );

  await client.query(
    `UPDATE pizzas
     SET descripcion = REPLACE(descripcion, 'El Patio', 'El Callejón'),
         updated_at = CURRENT_TIMESTAMP
     WHERE descripcion LIKE '%El Patio%'`
  );

  const presentaciones = [
    ["Hawaiana personal", "Hawaiana familiar", 10000],
    ["Champiñón y pollo personal", "Champiñón y pollo familiar", 12000],
    ["Mexicana personal", "Mexicana familiar", 15000],
    ["Pepperoni personal", "Pepperoni familiar", 12000],
    ["De la casa personal", "De la casa familiar", 15000],
  ];

  // La personal hereda imagen, descripción, stock y estado de su familiar.
  for (const [personal, familiar, precio] of presentaciones) {
    await client.query(
      `INSERT INTO pizzas (nombre, descripcion, precio, stock, imagen_url, categoria, activo)
       SELECT $1::varchar, descripcion, $2::numeric, stock, imagen_url, categoria, activo
       FROM pizzas
       WHERE nombre = $3::varchar
         AND NOT EXISTS (SELECT 1 FROM pizzas WHERE nombre = $1::varchar)
       LIMIT 1`,
      [personal, precio, familiar]
    );
  }

  await client.query(
    `INSERT INTO configuracion (clave, valor)
     VALUES ($1::varchar, $2::text)
     ON CONFLICT (clave) DO NOTHING`,
    [marca, "aplicado"]
  );

  console.log("Menú con presentaciones familiar y personal aplicado");
}

module.exports = initDb;
