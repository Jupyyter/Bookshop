import type { Metadata } from "next";
import { ForgotPasswordForm } from "@/components/auth-forms";

export const metadata: Metadata = { title: "Forgot your password?" };

export default function ForgotPasswordPage() {
  return (
    <main className="wrap page">
      <div className="max-w-md">
        <h1 className="page-title">Forgot your password?</h1>
        <p className="lead">Enter your email and we&apos;ll send you a link to choose a new one.</p>
        <ForgotPasswordForm />
      </div>
    </main>
  );
}
