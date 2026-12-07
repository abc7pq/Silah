import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { adminConfig, currentAdmin } from "@/lib/admin";
import { Logo } from "@/components/Brand";
import { AdminLoginForm } from "@/components/admin/LoginForm";

// Rendered per request: whether /admin exists depends on ADMIN_* env read at run time. A static build would freeze a
// 404 (or the form) into the build, so a changed env would need a rebuild instead of a restart.
export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "دخول الإدارة" };

export default async function AdminLogin() {
  if (!adminConfig()) notFound();
  if (await currentAdmin()) redirect("/admin");
  return (
    <main className="grid min-h-screen place-items-center px-4 py-10">
      <div className="w-full max-w-sm">
        <div className="mb-6 flex justify-center">
          <Logo />
        </div>
        <div className="box p-6">
          <h1 className="h1">إدارة المنصة</h1>
          <p className="sub">للمالك فقط. تحتاج كلمة المرور والرمز من تطبيق المصادقة.</p>
          <AdminLoginForm />
        </div>
      </div>
    </main>
  );
}
