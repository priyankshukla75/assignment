import { NextResponse } from "next/server";
import bcrypt from "bcrypt";
import { getCustomerByEmail } from "@/lib/data";
import { createSession } from "@/lib/session";

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
    const password = typeof body.password === "string" ? body.password : "";

    if (!email || !password) {
      return NextResponse.json({ success: false, message: "Email and password are required." }, { status: 400 });
    }

    const user = await getCustomerByEmail(email);
    if (!user || !(await bcrypt.compare(password, user.password))) {
      return NextResponse.json({ success: false, message: "Invalid email or password." }, { status: 401 });
    }
    if (user.disabled) {
      return NextResponse.json({ success: false, message: "This account is disabled. Contact an administrator." }, { status: 403 });
    }

    const session = {
      userId: String(user.user_id),
      name: user.name,
      email: user.email,
      role: user.role,
    };
    await createSession(session);

    return NextResponse.json({
      success: true,
      message: "Login successful.",
      user: { id: session.userId, name: session.name, email: session.email, role: session.role },
    });
  } catch (error) {
    console.error("Login failed:", error);
    return NextResponse.json({ success: false, message: "Unable to log in right now." }, { status: 500 });
  }
}
