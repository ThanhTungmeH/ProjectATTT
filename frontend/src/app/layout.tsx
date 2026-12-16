import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Fintech Security SOC - Active Defense Dashboard",
  description: "Real-time Security Monitoring Dashboard for Interbank Interest Rates Data Sync with ECDSA, Nonce, and Redis Rate Limiting",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="vi" suppressHydrationWarning>
      <body suppressHydrationWarning>{children}</body>
    </html>
  );
}
