import type { Metadata } from "next";
import "./globals.css";
export const metadata: Metadata = {
  title: "Clearcase · KYC workspace",
  description:
    "A shared workspace for evidence, review and accountable KYC decisions.",
  referrer: "no-referrer",
  robots: { index: false, follow: false },
  icons: { icon: "/favicon.svg" },
};
export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
