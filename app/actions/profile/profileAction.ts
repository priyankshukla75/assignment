"use server"

import { db } from "@/lib/db"
import { getSession } from "@/lib/session"

export async function getCustomerProfile() {
  const session = await getSession()

  if (!session) return null

  const [rows] = await db.query<{
    name: string;
    gender: string | null;
    dob: Date | string | null;
    email: string;
    contact_no: string | null;
  }[]>(
    "SELECT name, gender, dob, email, contact_no FROM users WHERE email = ?",
    [session.email]
  )

  return rows[0]
}

export async function updateCustomerField(
  column: string,
  value: string
) {
  const session = await getSession()

  if (!session) throw new Error("Unauthorized")

  const allowedColumns = new Set(["name", "gender", "dob", "contact_no"])
  if (!allowedColumns.has(column)) throw new Error("Invalid profile field")

  await db.query(
    `UPDATE users SET ${column} = ? WHERE email = ?`,
    [value, session.email]
  )

  return true
}
