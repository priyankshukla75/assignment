import { Pool, type PoolClient } from "pg";

const connectionString = process.env.DATABASE_URL;

if (!connectionString) {
  throw new Error("DATABASE_URL is required to connect to PostgreSQL.");
}

const databaseHost = new URL(connectionString).hostname.replace(/^\[|\]$/g, "");

export const pool = new Pool({
  connectionString,
  ssl: ["localhost", "127.0.0.1", "::1"].includes(databaseHost) ? false : true,
});

type QueryRows<T> = T[] & { insertId: number; affectedRows: number };
type DbValue = string | number | boolean | Date | null | Uint8Array;

export async function inTransaction<T>(work: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const result = await work(client);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

/** Keeps the existing query call shape while using PostgreSQL underneath. */
export const db = {
  async query<T extends unknown[] = Record<string, unknown>[]>(
    sql: string,
    values: DbValue[] = [],
  ): Promise<[QueryRows<T[number]>, unknown]> {
    let parameterIndex = 0;
    let postgresSql = sql.replace(/\?/g, () => `$${++parameterIndex}`);
    if (/^\s*INSERT\b/i.test(postgresSql) && !/\bRETURNING\b/i.test(postgresSql)) {
      postgresSql += " RETURNING *";
    }

    const result = await pool.query(postgresSql, values);
    const rows = result.rows as unknown as QueryRows<T[number]>;
    const firstRow = rows[0] as unknown as Record<string, unknown> | undefined;
    rows.insertId = Number(firstRow?.user_id ?? firstRow?.admin_id ?? firstRow?.product_id ?? firstRow?.order_id ?? firstRow?.address_id ?? firstRow?.category_id ?? firstRow?.control_id ?? firstRow?.cart_id ?? 0);
    rows.affectedRows = result.rowCount ?? 0;
    return [rows, result];
  },
};
