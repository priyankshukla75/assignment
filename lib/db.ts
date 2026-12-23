import { Pool } from "pg";

const connectionString = process.env.DATABASE_URL;

if (!connectionString) {
  throw new Error("DATABASE_URL is required to connect to PostgreSQL.");
}

const pool = new Pool({
  connectionString,
  ssl: true,
});

type QueryRows<T> = T[] & { insertId: number; affectedRows: number };

/** Keeps the existing query call shape while using PostgreSQL underneath. */
export const db = {
  async query<T extends unknown[] = Record<string, unknown>[]>(
    sql: string,
    values: any[] = [],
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
