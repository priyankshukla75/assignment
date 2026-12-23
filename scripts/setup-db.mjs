import fs from "node:fs";
import path from "node:path";
import { Pool } from "pg";

function getDatabaseUrl() {
  if (process.env.DATABASE_URL) return process.env.DATABASE_URL;

  const envPath = path.join(process.cwd(), ".env.local");
  if (!fs.existsSync(envPath)) throw new Error("DATABASE_URL is not configured.");

  const line = fs.readFileSync(envPath, "utf8")
    .split(/\r?\n/)
    .find((entry) => /^\s*DATABASE_URL\s*=/.test(entry));
  const value = line?.slice(line.indexOf("=") + 1).trim().replace(/^(['"])(.*)\1$/, "$2");
  if (!value) throw new Error("DATABASE_URL is not configured.");
  return value;
}

function getStatements(sql) {
  const statements = sql.match(
    /CREATE TABLE IF NOT EXISTS [\s\S]*?\n\);|(?:ALTER TABLE|UPDATE|CREATE (?:UNIQUE )?INDEX)[^;]*;/gi,
  );
  if (!statements?.length) throw new Error("No schema statements found in postgres.sql.");
  return statements;
}

async function setup() {
  const databaseUrl = getDatabaseUrl();
  const databaseHost = new URL(databaseUrl).hostname.replace(/^\[|\]$/g, "");
  const pool = new Pool({
    connectionString: databaseUrl,
    connectionTimeoutMillis: 15000,
    ssl: ["localhost", "127.0.0.1", "::1"].includes(databaseHost) ? false : true,
  });

  try {
    const schema = fs.readFileSync(path.join(process.cwd(), "postgres.sql"), "utf8");
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      for (const statement of getStatements(schema)) {
        await client.query(statement);
      }
      await client.query("COMMIT");
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }

    console.log("Website audit schema is ready.");
  } finally {
    await pool.end();
  }
}

setup().catch((error) => {
  console.error(`Database setup failed: ${error.message}`);
  process.exitCode = 1;
});
