import { NextResponse } from "next/server"
import { getCustomerByEmail } from "@/lib/data"
import { encrypt } from "@/lib/session"
import bcrypt from "bcrypt"

export async function POST(req: Request) {
  try {
    const body = await req.json()
    const { email, password, role } = body

    // Validation
    if (!email || !password || !role) {
      return NextResponse.json(
        { success: false, message: "Email, password required" },
        { status: 400 }
      )
    }

    let user: any = null
    let userId: string = ""

    // Role Based Fetch
    if (role === "customer") {
      user = await getCustomerByEmail(email)

      if (user) userId = user.user_id.toString()
    }

    else if (role === "employee") {
    //   user = await getEmployeeByEmail(email)

      if (user) userId = user.e_id.toString() // change if your column name is different
    }

    else if (role === "admin") {
    //   user = await getAdminByEmail(email)

      if (user) userId = user.a_id.toString() // change if your column name is different
    }

    else {
      return NextResponse.json(
        { success: false, message: "Invalid role selected" },
        { status: 400 }
      )
    }

    // User Exists?
    if (!user) {
      return NextResponse.json(
        { success: false, message: "Invalid email or password" },
        { status: 401 }
      )
    }

    // Compare Password
    const isMatch = await bcrypt.compare(password, user.password)

    if (!isMatch) {
      return NextResponse.json(
        { success: false, message: "Invalid email or password" },
        { status: 401 }
      )
    }

    //  Create Session Token
    const token = await encrypt({
      userId,
      name: user.name,
      email: user.email,
      role,
    })

    //  Response
    const response = NextResponse.json({
      success: true,
      message: "Login successful",
      user: {
        id: userId,
        name: user.name,
        email: user.email,
        role: role, //  correct
      },
    })

    //  Cookie Set
    response.cookies.set("session", token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: 60 * 60 * 24 * 7,
    })

    return response

  } catch (error) {
    console.error("Login Error:", error)

    return NextResponse.json(
      { success: false, message: "Server error" },
      { status: 500 }
    )
  }
}
