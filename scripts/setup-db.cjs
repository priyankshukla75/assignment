const fs = require("node:fs");
const path = require("node:path");
const { Pool } = require("pg");

const envPath = path.join(process.cwd(), ".env.local");
const envText = fs.readFileSync(envPath, "utf8");
const databaseUrl = envText.match(/^DATABASE_URL=(.*)$/m)?.[1]?.trim();

if (!databaseUrl) {
  throw new Error("DATABASE_URL is missing from .env.local");
}

const expectedTables = [
  "users",
  "admin",
  "categories",
  "products",
  "addresses",
  "carts",
  "category_control",
  "orders",
];

async function setup() {
  const pool = new Pool({
    connectionString: databaseUrl,
    connectionTimeoutMillis: 15000,
  });

  try {
    const existing = await pool.query(
      "SELECT table_name FROM information_schema.tables WHERE table_schema = $1 AND table_type = $2 ORDER BY table_name",
      ["public", "BASE TABLE"],
    );
    const names = existing.rows.map((row) => row.table_name);

    const schemaExists = expectedTables.every((table) => names.includes(table));
    if (!schemaExists && names.length > 0) {
      throw new Error(
        `Database is not empty and the app schema is incomplete. Existing tables: ${names.join(", ")}`,
      );
    }

    if (!schemaExists) {
      const schema = fs.readFileSync(path.join(process.cwd(), "postgres.sql"), "utf8");
      await pool.query(schema);
      console.log("PostgreSQL schema created successfully.");
    }

    const seed = fs.readFileSync(path.join(process.cwd(), "postgres-seed.sql"), "utf8");
    await pool.query(seed);
    console.log("Starter categories and products are ready.");
  } finally {
    await pool.end();
  }
}

setup().catch((error) => {
  console.error(`Database setup failed: ${error.message}`);
  process.exitCode = 1;
});
