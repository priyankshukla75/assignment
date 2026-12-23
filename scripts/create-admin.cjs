const fs = require("node:fs");
const path = require("node:path");
const bcrypt = require("bcrypt");
const { Pool } = require("pg");

const envText = fs.readFileSync(path.join(process.cwd(), ".env.local"), "utf8");
const databaseUrl = envText.match(/^DATABASE_URL=(.*)$/m)?.[1]?.trim();
const email = process.env.ADMIN_EMAIL?.trim().toLowerCase();
const password = process.env.ADMIN_PASSWORD;

if (!databaseUrl) throw new Error("DATABASE_URL is missing from .env.local");
if (!email || !password) throw new Error("Set ADMIN_EMAIL and ADMIN_PASSWORD to create the admin.");

async function createAdmin() {
  const passwordHash = await bcrypt.hash(password, 12);
  const pool = new Pool({ connectionString: databaseUrl, connectionTimeoutMillis: 15000 });

  try {
    await pool.query(
      `INSERT INTO admin (name, gender, dob, email, password, role)
       VALUES ($1, $2, $3, $4, $5, $6)
       ON CONFLICT (email) DO UPDATE
       SET name = EXCLUDED.name,
           password = EXCLUDED.password,
           role = EXCLUDED.role`,
      ["HyperCreation Admin", "unspecified", "2000-01-01", email, passwordHash, "head_admin"],
    );
    console.log(`Admin account is ready for ${email}.`);
  } finally {
    await pool.end();
  }
}

createAdmin().catch((error) => {
  console.error(`Admin setup failed: ${error.message}`);
  process.exitCode = 1;
});
