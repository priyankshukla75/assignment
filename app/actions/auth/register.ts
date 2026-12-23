"use server"

import { deleteSession } from '@/lib/session'
import { SignupFormSchema, FormState } from "@/lib/definitions"
import { createSession } from "@/lib/session"
import { redirect } from "next/navigation"
import { createCustomer } from "@/lib/data"

export async function Register(state: FormState, formData: FormData) {

  const validatedFields = SignupFormSchema.safeParse({
    name: formData.get("name"),
    gender: formData.get("gender"),
    dob: formData.get("dob"),
    email: formData.get("email"),
    password: formData.get("password"),
    contact_no: formData.get("contact_no"),
  })

  if (!validatedFields.success) {
    return {
      errors: validatedFields.error.flatten().fieldErrors,
    }
  }

  const { name, email, gender, dob, password, contact_no } =
    validatedFields.data

  try {

    const userId = await createCustomer({
      name,
      gender,
      dob,
      email,
      password,
      contact_no,
    })

    await createSession({
      userId: userId.toString(),
      name,
      email,
      role: "customer",
    })

  } catch (error: any) {

    return {
      message: error.message || "Failed to create account",
    }

  }

  redirect("/dashboard")
}
/* Logout */
export async function logout() {
    await deleteSession()
    redirect("/login")
}
