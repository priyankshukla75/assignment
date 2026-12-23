import { createHash, randomBytes } from "node:crypto";
import { NextResponse } from "next/server";
import { inTransaction, pool } from "@/lib/db";

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
    const token = randomBytes(32).toString("base64url");
    const tokenHash = createHash("sha256").update(token).digest("hex");

    if (email) {
      const lookup = await pool.query<{ user_id: string }>(
        "SELECT user_id FROM users WHERE LOWER(email) = LOWER($1) AND disabled = FALSE",
        [email],
      );
      if (lookup.rows[0]) {
        await inTransaction(async (client) => {
          await client.query(
            "UPDATE password_reset_tokens SET used_at = CURRENT_TIMESTAMP WHERE user_id = $1 AND used_at IS NULL",
            [lookup.rows[0].user_id],
          );
          await client.query(
            `INSERT INTO password_reset_tokens (token_hash, user_id, expires_at)
             VALUES ($1, $2, CURRENT_TIMESTAMP + INTERVAL '15 minutes')`,
            [tokenHash, lookup.rows[0].user_id],
          );
        });
      }
    }

    const response: { message: string; debugResetUrl?: string } = {
      message: "If that email belongs to an account, password reset instructions have been sent.",
    };
    if (process.env.NODE_ENV !== "production") {
      response.debugResetUrl = `${process.env.NEXT_PUBLIC_APP_URL ?? new URL(request.url).origin}/reset-password?token=${token}`;
    }
    return NextResponse.json(response);
  } catch (error) {
    console.error("Forgot-password request failed:", error);
    return NextResponse.json({ error: "Unable to process the reset request." }, { status: 500 });
  }
}
