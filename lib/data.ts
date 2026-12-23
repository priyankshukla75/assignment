import { db } from "./db";
import bcrypt from "bcrypt";

export interface CustomerData {
  name: string;
  gender: string;
  dob: Date | string;
  email: string;
  password: string;
  contact_no: string;
}

export interface CustomerRecord extends CustomerData {
  user_id: number;
  created_at: Date | string;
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
    `SELECT user_id, name, gender, dob, email, password, contact_no, created_at
     FROM users
     WHERE email = ?`,
    [email]
  );

  return rows[0] ?? null;
}

export async function createCustomer(data: CustomerData): Promise<number> {
  if (await getCustomerByEmail(data.email)) {
    throw new Error("Email already exists");
  }

  const hashedPassword = await bcrypt.hash(data.password, 10);
  const [result] = await db.query<any[]>(
    `INSERT INTO users (name, gender, dob, email, password, contact_no)
     VALUES (?, ?, ?, ?, ?, ?)`,
    [data.name, data.gender, data.dob, data.email, hashedPassword, data.contact_no]
  );

  return result.insertId;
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
  userId: number,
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
