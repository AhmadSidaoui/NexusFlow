import crypto from "node:crypto";
import { pool } from "./db.js";

const SESSION_COOKIE = "graph_session";
const SESSION_DAYS = 14;

function normalizeEmail(email) {
  return String(email || "").trim().toLowerCase();
}

function hashToken(token) {
  return crypto.createHash("sha256").update(token).digest("hex");
}

function hashPassword(password, salt = crypto.randomBytes(16).toString("hex")) {
  const passwordHash = crypto
    .pbkdf2Sync(String(password), salt, 210000, 32, "sha256")
    .toString("hex");
  return { passwordHash, salt };
}

function parseCookies(header = "") {
  return Object.fromEntries(
    header
      .split(";")
      .map((part) => part.trim())
      .filter(Boolean)
      .map((part) => {
        const [key, ...value] = part.split("=");
        return [key, decodeURIComponent(value.join("="))];
      }),
  );
}

export function getSessionCookieName() {
  return SESSION_COOKIE;
}

export function buildSessionCookie(token) {
  const maxAge = SESSION_DAYS * 24 * 60 * 60;
  return [
    `${SESSION_COOKIE}=${encodeURIComponent(token)}`,
    "HttpOnly",
    "SameSite=Lax",
    "Path=/",
    `Max-Age=${maxAge}`,
    process.env.NODE_ENV === "production" ? "Secure" : "",
  ]
    .filter(Boolean)
    .join("; ");
}

export function buildClearSessionCookie() {
  return `${SESSION_COOKIE}=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0`;
}

export async function registerUser(email, password) {
  if (!pool) {
    throw new Error("DATABASE_URL is required for user accounts.");
  }

  const cleanEmail = normalizeEmail(email);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
    const error = new Error("Enter a valid email address.");
    error.statusCode = 400;
    throw error;
  }

  if (String(password || "").length < 8) {
    const error = new Error("Password must be at least 8 characters.");
    error.statusCode = 400;
    throw error;
  }

  const { passwordHash, salt } = hashPassword(password);
  try {
    const result = await pool.query(
      `insert into users (email, password_hash, password_salt)
       values ($1, $2, $3)
       returning id, email`,
      [cleanEmail, passwordHash, salt],
    );
    return result.rows[0];
  } catch (error) {
    if (error.code === "23505") {
      const duplicate = new Error("An account already exists for that email.");
      duplicate.statusCode = 409;
      throw duplicate;
    }
    throw error;
  }
}

export async function verifyUser(email, password) {
  if (!pool) {
    throw new Error("DATABASE_URL is required for user accounts.");
  }

  const cleanEmail = normalizeEmail(email);
  const result = await pool.query(
    "select id, email, password_hash, password_salt from users where email = $1",
    [cleanEmail],
  );
  const user = result.rows[0];
  const genericError = new Error("Invalid email or password.");
  genericError.statusCode = 401;

  if (!user) throw genericError;

  const { passwordHash } = hashPassword(password, user.password_salt);
  const expected = Buffer.from(user.password_hash, "hex");
  const actual = Buffer.from(passwordHash, "hex");
  if (expected.length !== actual.length || !crypto.timingSafeEqual(expected, actual)) {
    throw genericError;
  }

  return { id: Number(user.id), email: user.email };
}

export async function createSession(userId) {
  const token = crypto.randomBytes(32).toString("base64url");
  const tokenHash = hashToken(token);
  const expiresAt = new Date(Date.now() + SESSION_DAYS * 24 * 60 * 60 * 1000);

  await pool.query(
    `insert into user_sessions (user_id, token_hash, expires_at)
     values ($1, $2, $3)`,
    [userId, tokenHash, expiresAt],
  );

  return token;
}

export async function getUserFromRequest(request) {
  if (!pool) return null;

  const token = parseCookies(request.headers.cookie || "")[SESSION_COOKIE];
  if (!token) return null;

  const result = await pool.query(
    `select users.id, users.email
     from user_sessions
     join users on users.id = user_sessions.user_id
     where user_sessions.token_hash = $1
       and user_sessions.expires_at > now()`,
    [hashToken(token)],
  );

  const user = result.rows[0];
  return user ? { id: Number(user.id), email: user.email, sessionToken: token } : null;
}

export async function deleteSession(token) {
  if (!pool || !token) return;
  await pool.query("delete from user_sessions where token_hash = $1", [hashToken(token)]);
}

export async function requireAuth(request, response, next) {
  try {
    const user = await getUserFromRequest(request);
    if (!user) {
      response.status(401).json({ error: "Please log in first." });
      return;
    }
    request.user = user;
    next();
  } catch (error) {
    next(error);
  }
}
