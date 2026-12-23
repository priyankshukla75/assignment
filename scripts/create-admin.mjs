import fs from "node:fs";
import path from "node:path";
import bcrypt from "bcrypt";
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

async function createAdmin() {
  const email = process.env.ADMIN_EMAIL?.trim().toLowerCase();
  const password = process.env.ADMIN_PASSWORD;
  if (!email || !password) throw new Error("Set ADMIN_EMAIL and ADMIN_PASSWORD to create the admin.");
  if (password.length < 12) throw new Error("ADMIN_PASSWORD must be at least 12 characters.");

  const passwordHash = await bcrypt.hash(password, 12);
  const databaseUrl = getDatabaseUrl();
  const databaseHost = new URL(databaseUrl).hostname.replace(/^\[|\]$/g, "");
  const pool = new Pool({
    connectionString: databaseUrl,
    connectionTimeoutMillis: 15000,
    ssl: ["localhost", "127.0.0.1", "::1"].includes(databaseHost) ? false : true,
  });

  try {
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      const result = await client.query(
        `INSERT INTO users (name, email, password, role, disabled)
       VALUES ($1, $2, $3, 'admin', FALSE)
       ON CONFLICT ((LOWER(email))) DO UPDATE
       SET name = EXCLUDED.name,
           password = EXCLUDED.password,
           role = 'admin',
           disabled = FALSE,
           updated_at = CURRENT_TIMESTAMP
       RETURNING user_id`,
        ["Audit Admin", email, passwordHash],
      );
      await client.query(
        `INSERT INTO subscriptions (user_id, plan, status)
         VALUES ($1, 'free', 'active')
         ON CONFLICT (user_id) DO NOTHING`,
        [result.rows[0].user_id],
      );
      await client.query("COMMIT");
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
    console.log("Admin account is ready.");
  } finally {
    await pool.end();
  }
}

createAdmin().catch((error) => {
  console.error(`Admin setup failed: ${error.message}`);
  process.exitCode = 1;
});
