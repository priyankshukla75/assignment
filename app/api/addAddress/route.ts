import { NextResponse } from "next/server"
import { cookies } from "next/headers"
import { jwtVerify } from "jose"

import { addCustomerAddress } from "@/lib/data"

const SECRET = process.env.JWT_SECRET || "super_secret_key"

//  Extract Customer ID from Token
async function getCustomerIdFromToken() {
    const cookieStore = await cookies()
    const token = cookieStore.get("session")?.value

    if (!token) return null

    const secretKey = new TextEncoder().encode(SECRET)

    const { payload }: any = await jwtVerify(token, secretKey)

    // Make sure this matches your login payload key
    const user_id = Number(payload.userId)
    const full_name = String(payload.name)

    if (isNaN(user_id) || !full_name) return null
    console.log("TOKEN:", token);
    return {user_id,full_name}
}

//  POST Route: Add Customer Address
export async function POST(req: Request) {
    try {
        // Get customer ID
const user = await getCustomerIdFromToken()

if (!user) {
    return NextResponse.json(
        { error: "Unauthorized" },
        { status: 401 }
    )
}

const { user_id, full_name } = user

        //  Get form data
        const body = await req.json()

        const {  phone, pincode, city, state, country} = body

        // Validation
        if ( !city || !state || !country || !pincode || !phone) {
            return NextResponse.json(
                { error: "All fields are required" },
                { status: 400 }
            )
        }

        //  Call helper function from data.ts
        const data = await addCustomerAddress({
            user_id,
            full_name,
            phone,
            pincode,
            city,
            state,
            country,
        })

        return NextResponse.json({
            success: true,
            message: "Address added successfully ",
            data,
        })
    } catch (error) {
        console.error("Add Address Error:", error)

        return NextResponse.json(
            { error: "Failed to add address" },
            { status: 500 }
        )
    }
}
