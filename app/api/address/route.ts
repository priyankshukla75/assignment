import { NextResponse } from "next/server"
import { db } from "@/lib/db"
import { getCustomerAddress } from "@/lib/data"
import { getSession } from "@/lib/session"

//  GET Route: Fetch Addresses with Pagination
export async function GET(req: Request) {
  try {
    const session = await getSession()

    if (!session) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
    }
    const customerId = session.userId

    //  Get page from query params
    const { searchParams } = new URL(req.url)
    const page = Number(searchParams.get("page")) || 1

    // Use your data.ts pagination function
    const result = await getCustomerAddress(customerId, page, 3)

    return NextResponse.json(result)
  } catch (error) {
    console.error("Fetch Address Error:", error)

    return NextResponse.json(
      { error: "Failed to fetch addresses" },
      { status: 500 }
    )
  }
}

//  DELETE Route (same as yours)
export async function DELETE(req: Request) {
  try {
    const session = await getSession()

    if (!session) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
    }
    const customerId = session.userId

    const { searchParams } = new URL(req.url)
    const id = searchParams.get("id")

    if (!id) {
      return NextResponse.json(
        { error: "Address ID required" },
        { status: 400 }
      )
    }

    await db.query(
      `DELETE FROM addresses 
       WHERE address_id = ? AND user_id = ?`,
      [id, customerId]
    )

    return NextResponse.json({
      success: true,
      message: "Address deleted successfully",
    })
  } catch (error) {
    console.error("Delete Error:", error)

    return NextResponse.json(
      { error: "Something went wrong" },
      { status: 500 }
    )
  }
}
