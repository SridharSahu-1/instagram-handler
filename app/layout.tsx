import type { Metadata } from "next";
import "./globals.css";
export const maxDuration=300;
export const metadata: Metadata = {
  title: "Instagram Handler — Content Studio",
  description: "Your independent Instagram content studio",
};
export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
