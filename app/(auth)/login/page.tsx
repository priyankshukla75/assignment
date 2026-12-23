"use client"
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useAuth } from "@/context/AuthContext";


export default function Login() {
  const router = useRouter();
  const [msg, setMsg] = useState("");

  const { setLoginData } = useAuth();

  const [formData, setFormData] = useState({
    userEmail: "",
    password: "",
    role: "",
  });

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setFormData({
      ...formData,
      [e.target.name]: e.target.value,
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await fetch("/api/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          email: formData.userEmail,
          password: formData.password,
        }),
      });

      const data: {
        success: boolean;
        message: string;
        user?: { id: string; name: string; email: string; role: "user" | "admin" };
      } = await res.json();

      if (res.ok && data.success) {
        setLoginData(data);
        router.push("/dashboard");
        router.refresh();
      } else {
        setMsg(data.message);
      }
    } catch (error) {
      console.error("Login Error:", error);
      setMsg("Something went wrong!");
    }
  };
  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-50 px-4 py-10">
      <div className="flex w-full max-w-md flex-col items-center rounded-2xl border border-slate-200 bg-white p-2 text-[#0B1C3D] shadow-xl">

        <form onSubmit={handleSubmit} className="flex w-full flex-col gap-3 p-5">
          <h1 className="self-center text-2xl font-semibold">Sign in</h1>
          <label htmlFor="userEmail" className="text-[#0B1C3D]">Email</label>
          <input
            placeholder="Enter email"
            type="email"
            name="userEmail"
            id="userEmail"
            autoComplete="email"
            required
            value={formData.userEmail}
            onChange={handleChange}
            className="w-full rounded-lg border border-slate-300 bg-white p-3 text-[#0B1C3D] outline-none transition focus:border-[#0B1C3D] focus:ring-2 focus:ring-[#0B1C3D]/20"
          />
          <label htmlFor="password" className="text-[#0B1C3D]">Password</label>
          <input
            placeholder="Password"
            type="password"
            name="password"
            id="password"
            autoComplete="current-password"
            required
            value={formData.password}
            onChange={handleChange}
            className="w-full rounded-lg border border-slate-300 bg-white p-3 text-[#0B1C3D] outline-none transition focus:border-[#0B1C3D] focus:ring-2 focus:ring-[#0B1C3D]/20"
          />
          <Link href="/forgot-password" className="self-end text-sm text-[#0B1C3D] underline">
            Forgot password?
          </Link>
          <button
            type="submit"
            className="mt-3 rounded-lg border border-[#0B1C3D] bg-[#0B1C3D] px-4 py-2 font-medium text-white transition hover:bg-white hover:text-[#0B1C3D] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0B1C3D]"
          >
            Login
          </button>
          <div className="flex flex-wrap justify-center gap-1 p-3 text-sm">
            <p className="text-[#0B1C3D]">Don&apos;t have an account?</p>
            <Link href="/register" className="text-red-500 text-[16px]">
              Sign Up
            </Link>

          </div>
        </form>
        {msg && <p role="alert" className="px-4 pb-4 text-center text-sm text-red-600">{msg}</p>}
      </div>
    </main>
  );
}
