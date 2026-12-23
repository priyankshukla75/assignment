import { ForgotPasswordForm } from "@/components/auth/PasswordRecoveryForms";

export default function ForgotPasswordPage() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-50 px-4 py-10">
      <section className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-7 shadow-xl">
        <h1 className="mb-2 text-2xl font-semibold text-[#0B1C3D]">Reset your password</h1>
        <p className="mb-6 text-sm text-slate-600">Enter your account email to request a reset link.</p>
        <ForgotPasswordForm />
      </section>
    </main>
  );
}
