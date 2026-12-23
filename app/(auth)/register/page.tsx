"use client"

import { useActionState } from "react";
import Link from "next/link";
import { Register } from "@/app/actions/auth/register";

export default function RegisterPage() {
    const [state, action, pending] = useActionState(Register, undefined);
    return (
            <main className="flex min-h-screen items-center justify-center bg-slate-50 px-4 py-10">
            <div className="w-full max-w-md rounded-2xl border border-[#0B1C3D]/15 bg-white shadow-xl">
                <form action={action} className="flex w-full flex-col gap-2 p-5 text-[#0B1C3D] sm:p-7">
                    <h1 className="self-center text-2xl font-semibold">Create account</h1>
                    <label htmlFor="name">Name</label>
                    <input
                        type="text"
                        id="name"
                        name="name"
                        autoComplete="name"
                        required
                        className="w-full rounded-lg border border-slate-300 bg-white p-3 text-[#0B1C3D] outline-none transition focus:border-[#0B1C3D] focus:ring-2 focus:ring-[#0B1C3D]/20"
                    />
                    {state?.errors?.name && <p role="alert" className="text-sm text-red-600">{state.errors.name.join(" ")}</p>}
                    <label htmlFor="email">Email</label>
                    <input
                        type="email"
                        id="email"
                        name="email"
                        autoComplete="email"
                        required
                        className="w-full rounded-lg border border-slate-300 bg-white p-3 text-[#0B1C3D] outline-none transition focus:border-[#0B1C3D] focus:ring-2 focus:ring-[#0B1C3D]/20"
                    />
                    {state?.errors?.email && <p role="alert" className="text-sm text-red-600">{state.errors.email.join(" ")}</p>}
                    {state?.message && (
                        <p role="alert" className="text-sm text-red-600">{state.message}</p>
                    )}
                    <label htmlFor="password">Password</label>
                    <input
                        type="password"
                        id="password"
                        name="password"
                        autoComplete="new-password"
                        minLength={12}
                        required
                        className="w-full rounded-lg border border-slate-300 bg-white p-3 text-[#0B1C3D] outline-none transition focus:border-[#0B1C3D] focus:ring-2 focus:ring-[#0B1C3D]/20"
                    />
                    {state?.errors?.password && (
                        <p role="alert" className="text-sm text-red-600">{state.errors.password.join(" ")}</p>
                    )}
                    <button
                        type="submit"
                        disabled={pending}
                        className="mt-3 rounded-lg border border-[#0B1C3D] bg-[#0B1C3D] px-4 py-2 font-medium text-white transition hover:bg-white hover:text-[#0B1C3D] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0B1C3D] disabled:cursor-not-allowed disabled:opacity-60">
                        {pending ? "Creating account..." : "Create account"}
                    </button>
                    <div className="flex flex-wrap justify-center gap-1 p-3 text-sm">
                        <p className="text-[#0B1C3D]">Already have an account?</p>
                        <Link href="/login" className="text-red-500 text-[16px]">
                            Login
                        </Link>
                    </div>
                </form>
            </div>
            </main>
    );
}
