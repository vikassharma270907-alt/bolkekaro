import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "BolKeKaro — Bol do. 2 minute mein shuru.",
  description:
    "Turn a messy Hinglish or Indian-language voice excuse into one 2-minute first step, a ready draft, and a spoken nudge using 5 Sarvam AI APIs.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
