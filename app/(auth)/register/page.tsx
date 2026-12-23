"use client"

import { useActionState } from "react";
import Link from "next/link";
import { Register } from "@/app/actions/auth/register";

const initialState = {
    message: "",
    errors: {},
}

export default function RegisterPage() {
    const [state, action, pending] = useActionState(Register, undefined);
    console.log(action)
    return (
            <main className="flex min-h-screen items-center justify-center bg-slate-50 px-4 py-10">
            <div className="w-full max-w-md rounded-2xl border border-[#0B1C3D]/15 bg-white shadow-xl">
                <form action={action} className="flex w-full flex-col gap-2 p-5 text-[#0B1C3D] sm:p-7">
                    <p className="self-center text-2xl font-semibold">Register</p>
                    <label>Name:</label>
                    <input
                        type="text"
                        id="name"
                        name="name"
                        className="w-full rounded-lg border border-slate-300 bg-white p-3 text-[#0B1C3D] outline-none transition focus:border-[#0B1C3D] focus:ring-2 focus:ring-[#0B1C3D]/20"
                    />
                    {state?.errors?.name && <p className="text-red-600 ">{state.errors.name}</p>}
                    <label>Gender:</label>
                    <select
                        name="gender"
                        defaultValue=""
                        required
                        className="w-full rounded-lg border border-slate-300 bg-white p-3 text-[#0B1C3D] outline-none focus:border-[#0B1C3D] focus:ring-2 focus:ring-[#0B1C3D]/20"
                    >
                        <option value="" disabled>Select gender</option>
                        <option value="male">Male</option>
                        <option value="female">Female</option>
                        <option value="other">Other</option>
                    </select>
                    {/* ................ */}

                    {state?.errors?.gender && <p className="text-red-600">{state.errors.gender}</p>}
                    <label>DOB:</label>
                    <input
                        type="date"
                        id="dob"
                        name="dob"
                        className="w-full rounded-lg border border-slate-300 bg-white p-3 text-[#0B1C3D] outline-none transition focus:border-[#0B1C3D] focus:ring-2 focus:ring-[#0B1C3D]/20"
                    />
                    <label>Email:</label>
                    <input
                        type="email"
                        id="email"
                        name="email"
                        className="w-full rounded-lg border border-slate-300 bg-white p-3 text-[#0B1C3D] outline-none transition focus:border-[#0B1C3D] focus:ring-2 focus:ring-[#0B1C3D]/20"
                    />
                    {state?.errors?.email && <p className="text-red-600 ">{state.errors.email}</p>}
                    {state?.message && (
                        <p className="text-red-600 ">{state.message}</p>
                    )}
                    <label>Password:</label>
                    <input
                        type="password"
                        id="password"
                        name="password"
                        className="w-full rounded-lg border border-slate-300 bg-white p-3 text-[#0B1C3D] outline-none transition focus:border-[#0B1C3D] focus:ring-2 focus:ring-[#0B1C3D]/20"
                    />
                    {state?.errors?.password && (
                        <div>
                            <p className="text-red-600 ">Password must:</p>
                            <ul>
                                {state.errors.password.map((error) => (
                                    <li key={error}>- {error}</li>
                                ))}
                            </ul>
                        </div>
                    )}
                    <label>Contact no:</label>
                    <input
                        type="text"
                        id="contact_no"
                        name="contact_no"
                        className="w-full rounded-lg border border-slate-300 bg-white p-3 text-[#0B1C3D] outline-none transition focus:border-[#0B1C3D] focus:ring-2 focus:ring-[#0B1C3D]/20"
                    />
                    <button
                        type="submit"
                        disabled={pending}
                        className="mt-3 rounded-lg border border-[#0B1C3D] bg-[#0B1C3D] px-4 py-2 font-medium text-white transition hover:bg-white hover:text-[#0B1C3D] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0B1C3D] disabled:cursor-not-allowed disabled:opacity-60">
                        {pending ? "Registering..." : "Submit"}
                    </button>
                    <div className="flex flex-wrap justify-center gap-1 p-3 text-sm">
                        <p className="text-[#0B1C3D]">If you already have an account ?{" "}</p>
                        <Link href="/login" className="text-red-500 text-[16px]">
                            Login
                        </Link>
                    </div>
                </form>
            </div>
            </main>
    );
}
