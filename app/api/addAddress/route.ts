import { NextResponse } from "next/server"
import { addCustomerAddress } from "@/lib/data"
import { getSession } from "@/lib/session"

//  POST Route: Add Customer Address
export async function POST(req: Request) {
    try {
        // Get customer ID
const session = await getSession()

if (!session) {
    return NextResponse.json(
        { error: "Unauthorized" },
        { status: 401 }
    )
}

const user_id = session.userId
const full_name = session.name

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
