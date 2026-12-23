import { createHash, randomBytes, randomUUID } from "node:crypto";
import { jwtVerify, SignJWT } from "jose";
import { cookies } from "next/headers";
import { inTransaction, pool } from "@/lib/db";

const ACCESS_COOKIE = "audit_access";
const REFRESH_COOKIE = "audit_refresh";
const ACCESS_TTL_SECONDS = 15 * 60;
const REFRESH_TTL_DAYS = 30;

export type UserRole = "user" | "admin";

export type SessionPayload = {
  userId: string;
  name: string;
  email: string;
  role: UserRole;
};

type UserSessionRow = { user_id: string; name: string; email: string; role: UserRole };
type RefreshResult = {
  accessToken: string;
  refreshToken: string;
  session: SessionPayload;
};
type RefreshAlreadyRotated = { alreadyRotated: true };
const REFRESH_CONCURRENCY_GRACE_SECONDS = 30;

function getSecretKey() {
  const secret = process.env.JWT_SECRET;
  if (!secret || secret.length < 32) {
    throw new Error("JWT_SECRET must be configured with at least 32 characters.");
  }
  return new TextEncoder().encode(secret);
}

function hashToken(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

function createRefreshToken() {
  return randomBytes(48).toString("base64url");
}

async function createAccessToken(session: SessionPayload, sessionId: string) {
  return new SignJWT({ ...session, sessionId })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(`${ACCESS_TTL_SECONDS}s`)
    .sign(getSecretKey());
}

function setSessionCookies(
  cookieStore: Awaited<ReturnType<typeof cookies>>,
  accessToken: string,
  refreshToken: string,
) {
  const secure = process.env.NODE_ENV === "production";
  cookieStore.set(ACCESS_COOKIE, accessToken, {
    httpOnly: true,
    secure,
    sameSite: "lax",
    path: "/",
    maxAge: ACCESS_TTL_SECONDS,
  });
  cookieStore.set(REFRESH_COOKIE, refreshToken, {
    httpOnly: true,
    secure,
    sameSite: "lax",
    path: "/",
    maxAge: REFRESH_TTL_DAYS * 24 * 60 * 60,
  });
}

function clearSessionCookies(cookieStore: Awaited<ReturnType<typeof cookies>>) {
  cookieStore.delete(ACCESS_COOKIE);
  cookieStore.delete(REFRESH_COOKIE);
}

export async function createSession(user: SessionPayload): Promise<void> {
  const sessionId = randomUUID();
  const familyId = randomUUID();
  const refreshToken = createRefreshToken();
  const expiresAt = new Date(Date.now() + REFRESH_TTL_DAYS * 24 * 60 * 60 * 1000);
  const accessToken = await createAccessToken(user, sessionId);

  await pool.query(
    `INSERT INTO auth_sessions (session_id, family_id, user_id, refresh_token_hash, expires_at)
     VALUES ($1, $2, $3, $4, $5)`,
    [sessionId, familyId, user.userId, hashToken(refreshToken), expiresAt],
  );

  setSessionCookies(await cookies(), accessToken, refreshToken);
}

async function getActiveUserSession(sessionId: string, userId: string): Promise<SessionPayload | null> {
  const result = await pool.query<UserSessionRow>(
    `SELECT u.user_id, u.name, u.email, u.role
     FROM auth_sessions s
     JOIN users u ON u.user_id = s.user_id
     WHERE s.session_id = $1 AND s.user_id = $2
       AND s.revoked_at IS NULL AND s.expires_at > CURRENT_TIMESTAMP
       AND u.disabled = FALSE`,
    [sessionId, userId],
  );
  const row = result.rows[0];
  return row ? { userId: row.user_id, name: row.name, email: row.email, role: row.role } : null;
}

async function getUserByRefreshToken(refreshToken: string): Promise<SessionPayload | null> {
  const result = await pool.query<UserSessionRow>(
    `SELECT u.user_id, u.name, u.email, u.role
     FROM auth_sessions s
     JOIN users u ON u.user_id = s.user_id
     WHERE s.refresh_token_hash = $1
       AND s.revoked_at IS NULL AND s.expires_at > CURRENT_TIMESTAMP
       AND u.disabled = FALSE`,
    [hashToken(refreshToken)],
  );
  const row = result.rows[0];
  return row ? { userId: row.user_id, name: row.name, email: row.email, role: row.role } : null;
}

export async function getSession(): Promise<SessionPayload | null> {
  const cookieStore = await cookies();
  const accessToken = cookieStore.get(ACCESS_COOKIE)?.value;
  const refreshToken = cookieStore.get(REFRESH_COOKIE)?.value;

  if (accessToken) {
    try {
      const { payload } = await jwtVerify(accessToken, getSecretKey(), { algorithms: ["HS256"] });
      if (
        typeof payload.sessionId === "string" &&
        typeof payload.userId === "string"
      ) {
        const session = await getActiveUserSession(payload.sessionId, payload.userId);
        if (session) return session;
      }
    } catch {
      // An expired access token may still have a valid refresh token.
    }
  }

  return refreshToken ? getUserByRefreshToken(refreshToken) : null;
}

export async function rotateRefreshToken(
  refreshToken: string,
): Promise<RefreshResult | RefreshAlreadyRotated | null> {
  const oldHash = hashToken(refreshToken);
  const newRefreshToken = createRefreshToken();
  const newSessionId = randomUUID();
  const expiresAt = new Date(Date.now() + REFRESH_TTL_DAYS * 24 * 60 * 60 * 1000);

  const result = await inTransaction<{ sessionId: string; session: SessionPayload } | RefreshAlreadyRotated | null>(async (client) => {
    const lookup = await client.query<{
      session_id: string;
      family_id: string;
      user_id: string;
      revoked_at: Date | null;
      replaced_by: string | null;
      recently_rotated: boolean;
      expires_at: Date;
      name: string;
      email: string;
      role: UserRole;
      disabled: boolean;
    }>(
      `SELECT s.session_id, s.family_id, s.user_id, s.revoked_at, s.replaced_by, s.expires_at,
              (s.revoked_at >= CURRENT_TIMESTAMP - ($2::integer * INTERVAL '1 second')
                AND s.replaced_by IS NOT NULL) AS recently_rotated,
              u.name, u.email, u.role, u.disabled
       FROM auth_sessions s
       JOIN users u ON u.user_id = s.user_id
       WHERE s.refresh_token_hash = $1
       FOR UPDATE OF s`,
      [oldHash, REFRESH_CONCURRENCY_GRACE_SECONDS],
    );
    const existing = lookup.rows[0];
    if (!existing) return null;

    if (existing.expires_at <= new Date() || existing.disabled) {
      await client.query(
        "UPDATE auth_sessions SET revoked_at = COALESCE(revoked_at, CURRENT_TIMESTAMP) WHERE family_id = $1",
        [existing.family_id],
      );
      return null;
    }
    if (existing.revoked_at && existing.recently_rotated) return { alreadyRotated: true as const };
    if (existing.revoked_at) {
      await client.query(
        "UPDATE auth_sessions SET revoked_at = COALESCE(revoked_at, CURRENT_TIMESTAMP) WHERE family_id = $1",
        [existing.family_id],
      );
      return null;
    }

    await client.query(
      `UPDATE auth_sessions
       SET revoked_at = CURRENT_TIMESTAMP, replaced_by = $2
       WHERE session_id = $1`,
      [existing.session_id, newSessionId],
    );
    await client.query(
      `INSERT INTO auth_sessions (session_id, family_id, user_id, refresh_token_hash, expires_at)
       VALUES ($1, $2, $3, $4, $5)`,
      [newSessionId, existing.family_id, existing.user_id, hashToken(newRefreshToken), expiresAt],
    );

    return {
      sessionId: newSessionId,
      session: {
        userId: existing.user_id,
        name: existing.name,
        email: existing.email,
        role: existing.role,
      },
    };
  });

  if (!result) return null;
  if ("alreadyRotated" in result) return result;
  return {
    accessToken: await createAccessToken(result.session, result.sessionId),
    refreshToken: newRefreshToken,
    session: result.session,
  };
}

export async function setRotatedSessionCookies(result: RefreshResult) {
  setSessionCookies(await cookies(), result.accessToken, result.refreshToken);
}

export async function deleteSession() {
  const cookieStore = await cookies();
  const refreshToken = cookieStore.get(REFRESH_COOKIE)?.value;

  try {
    if (refreshToken) {
      await pool.query(
        `UPDATE auth_sessions
         SET revoked_at = COALESCE(revoked_at, CURRENT_TIMESTAMP)
         WHERE family_id = (
           SELECT family_id FROM auth_sessions WHERE refresh_token_hash = $1 LIMIT 1
         )`,
        [hashToken(refreshToken)],
      );
    }
  } finally {
    clearSessionCookies(cookieStore);
  }
}
