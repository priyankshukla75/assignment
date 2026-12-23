import { createHash } from "node:crypto";
import { NextResponse } from "next/server";
import bcrypt from "bcrypt";
import { inTransaction } from "@/lib/db";

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const token = typeof body.token === "string" ? body.token : "";
    const password = typeof body.password === "string" ? body.password : "";

    if (token.length < 32 || password.length < 12) {
      return NextResponse.json(
        { error: "Use a valid reset link and a password of at least 12 characters." },
        { status: 400 },
      );
    }

    const tokenHash = createHash("sha256").update(token).digest("hex");
    const passwordHash = await bcrypt.hash(password, 12);
    const changed = await inTransaction(async (client) => {
      const lookup = await client.query<{ user_id: string }>(
        `SELECT user_id FROM password_reset_tokens
         WHERE token_hash = $1 AND used_at IS NULL AND expires_at > CURRENT_TIMESTAMP
         FOR UPDATE`,
        [tokenHash],
      );
      const reset = lookup.rows[0];
      if (!reset) return false;

      await client.query(
        "UPDATE users SET password = $1, updated_at = CURRENT_TIMESTAMP WHERE user_id = $2",
        [passwordHash, reset.user_id],
      );
      await client.query(
        "UPDATE password_reset_tokens SET used_at = CURRENT_TIMESTAMP WHERE token_hash = $1",
        [tokenHash],
      );
      await client.query(
        "UPDATE auth_sessions SET revoked_at = COALESCE(revoked_at, CURRENT_TIMESTAMP) WHERE user_id = $1",
        [reset.user_id],
      );
      return true;
    });

    if (!changed) {
      return NextResponse.json({ error: "This reset link is invalid or has expired." }, { status: 400 });
    }
    return NextResponse.json({ success: true, message: "Password updated. You can now sign in." });
  } catch (error) {
    console.error("Password reset failed:", error);
    return NextResponse.json({ error: "Unable to reset the password right now." }, { status: 500 });
  }
}
