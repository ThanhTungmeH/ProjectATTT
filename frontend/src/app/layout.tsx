import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Fintech Security SOC - MITM & Replay Attack Defense",
  description: "Real-time Security Monitoring Dashboard for Interbank Interest Rates Data Sync with HMAC-SHA256, Nonce, and Redis Blacklist",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="vi">
      <body>{children}</body>
    </html>
  );
}
