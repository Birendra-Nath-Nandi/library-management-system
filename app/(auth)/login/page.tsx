import { Suspense } from "react";
import type { Metadata } from "next";
import { LoginForm } from "@/components/auth/login-form";

export const metadata: Metadata = { title: "Sign in" };

export default function LoginPage() {
  // useSearchParams (the ?next= redirect) needs a Suspense boundary in the App Router
  return (
    <Suspense fallback={null}>
      <LoginForm />
    </Suspense>
  );
}
