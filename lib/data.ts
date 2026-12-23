import { db, inTransaction } from "./db";
import bcrypt from "bcrypt";

export interface CustomerData {
  name: string;
  gender?: string;
  dob?: Date | string;
  email: string;
  password: string;
  contact_no?: string;
}

export interface CustomerRecord extends CustomerData {
  user_id: number | string;
  created_at: Date | string;
  role: "user" | "admin";
  disabled: boolean;
}

export interface CustomerAddress {
  address_id: number | string;
  user_id: number | string;
  full_name: string;
  phone: string;
  pincode: string;
  city: string;
  state: string;
  country: string;
  is_default: boolean;
  created_at: Date | string;
}

export async function getCustomerByEmail(email: string): Promise<CustomerRecord | null> {
  const [rows] = await db.query<CustomerRecord[]>(
    `SELECT user_id, name, gender, dob, email, password, contact_no, role, disabled, created_at
     FROM users
     WHERE LOWER(email) = LOWER(?)`,
    [email.trim()]
  );

  return rows[0] ?? null;
}

export async function createCustomer(data: CustomerData): Promise<string> {
  const hashedPassword = await bcrypt.hash(data.password, 10);
  return inTransaction(async (client) => {
    const result = await client.query<{ user_id: string }>(
      `INSERT INTO users (name, gender, dob, email, password, contact_no)
       VALUES ($1, $2, $3, $4, $5, $6)
       RETURNING user_id`,
      [
        data.name.trim(),
        data.gender ?? null,
        data.dob || null,
        data.email.trim().toLowerCase(),
        hashedPassword,
        data.contact_no ?? null,
      ]
    );
    const userId = result.rows[0]?.user_id;
    if (!userId) throw new Error("Account creation did not return a user ID");

    await client.query(
      `INSERT INTO subscriptions (user_id, plan, status)
       VALUES ($1, 'free', 'active')`,
      [userId]
    );
    return userId;
  });
}

export async function addCustomerAddress(
  address: Pick<CustomerAddress, "user_id" | "full_name" | "phone" | "pincode" | "city" | "state" | "country">
): Promise<CustomerAddress> {
  const [rows] = await db.query<CustomerAddress[]>(
    `INSERT INTO addresses (user_id, full_name, phone, pincode, city, state, country)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [
      address.user_id,
      address.full_name,
      address.phone,
      address.pincode,
      address.city,
      address.state,
      address.country,
    ]
  );

  const createdAddress = rows[0];
  if (!createdAddress) {
    throw new Error("Address insert did not return a record");
  }

  return createdAddress;
}

export async function getCustomerAddress(
  userId: number | string,
  page: number,
  pageSize: number
): Promise<{ addresses: CustomerAddress[]; currentPage: number; totalPages: number; totalAddresses: number }> {
  const safePage = Number.isFinite(page) ? Math.max(1, Math.floor(page)) : 1;
  const safePageSize = Number.isFinite(pageSize) ? Math.max(1, Math.floor(pageSize)) : 1;
  const offset = (safePage - 1) * safePageSize;

  const [[addresses], [countRows]] = await Promise.all([
    db.query<CustomerAddress[]>(
      `SELECT address_id, user_id, full_name, phone, pincode, city, state, country, is_default, created_at
       FROM addresses
       WHERE user_id = ?
       ORDER BY created_at DESC, address_id DESC
       LIMIT ? OFFSET ?`,
      [userId, safePageSize, offset]
    ),
    db.query<{ total: string | number }[]>(
      `SELECT COUNT(*) AS total
       FROM addresses
       WHERE user_id = ?`,
      [userId]
    ),
  ]);
  const totalAddresses = Number(countRows[0]?.total ?? 0);

  return {
    addresses,
    currentPage: safePage,
    totalPages: Math.ceil(totalAddresses / safePageSize),
    totalAddresses,
  };
}
