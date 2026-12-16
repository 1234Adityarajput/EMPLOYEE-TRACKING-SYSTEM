import type { Metadata } from "next";
import { AppShell } from "@/components/layout/AppShell";
import { ToastProvider } from "@/components/ui/ToastProvider";
import "./globals.css";

export const metadata: Metadata = {
  title: "Workforce360 | Enterprise WFH & Workforce Operations",
  description:
    "Workforce360 Foundation Console — FastAPI, PostgreSQL, Next.js, and PySide6 Desktop Agent Integration.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="dark">
      <body className="min-h-screen bg-[#09090b] font-sans antialiased selection:bg-violet-500/30 selection:text-violet-100">
        <ToastProvider>
          <AppShell>{children}</AppShell>
        </ToastProvider>
      </body>
    </html>
  );
}
