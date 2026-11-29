import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "A.N. Mansion Accounts",
  description: "Rent and expense accounts",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
