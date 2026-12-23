import { NextResponse } from "next/server";
import { inTransaction, db } from "@/lib/db";
import { getSession } from "@/lib/session";

export async function GET() {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  if (session.role !== "admin") return NextResponse.json({ error: "Administrator access required." }, { status: 403 });

  try {
    const [users] = await db.query<Record<string, unknown>[]>(
      `SELECT u.user_id, u.name, u.email, u.role, u.disabled, u.created_at,
              COALESCE(s.plan, 'free') AS plan
       FROM users u
       LEFT JOIN subscriptions s ON s.user_id = u.user_id
       ORDER BY u.created_at DESC`,
    );
    return NextResponse.json({ users });
  } catch (error) {
    console.error("Could not load admin user list:", error);
    return NextResponse.json({ error: "Could not load users." }, { status: 500 });
  }
}

export async function PATCH(request: Request) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  if (session.role !== "admin") return NextResponse.json({ error: "Administrator access required." }, { status: 403 });

  try {
    const body = await request.json();
    const userId = typeof body.userId === "string" ? body.userId : "";
    const disabled = body.disabled;
    if (!/^\d+$/.test(userId) || typeof disabled !== "boolean") {
      return NextResponse.json({ error: "A valid user ID and disabled state are required." }, { status: 400 });
    }
    if (userId === session.userId && disabled) {
      return NextResponse.json({ error: "You cannot disable your own administrator account." }, { status: 409 });
    }

    const updated = await inTransaction(async (client) => {
      const result = await client.query(
        `UPDATE users SET disabled = $2, updated_at = CURRENT_TIMESTAMP
         WHERE user_id = $1 AND role = 'user' RETURNING user_id`,
        [userId, disabled],
      );
      if (result.rowCount === 0) return false;
      if (disabled) {
        await client.query(
          "UPDATE auth_sessions SET revoked_at = COALESCE(revoked_at, CURRENT_TIMESTAMP) WHERE user_id = $1",
          [userId],
        );
      }
      return true;
    });
    if (!updated) return NextResponse.json({ error: "User not found." }, { status: 404 });
    return NextResponse.json({ success: true, disabled });
  } catch (error) {
    console.error("Could not update user account:", error);
    return NextResponse.json({ error: "Could not update the account." }, { status: 500 });
  }
}
