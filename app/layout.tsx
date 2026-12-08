import type { Metadata } from "next";
import "./globals.css";
export const metadata: Metadata = {
  title: "Clearcase · KYC lifecycle for fintechs",
  description:
    "Onboarding, risk decisions and ongoing customer review for payment and e-money teams. Explore the fictional end-to-end demonstration.",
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
