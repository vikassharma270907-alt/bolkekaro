import type { Metadata } from "next";
import {
  Fraunces,
  JetBrains_Mono,
  Noto_Sans_Devanagari,
  Noto_Sans_Tamil,
  Plus_Jakarta_Sans,
} from "next/font/google";
import { AppAuthProvider } from "@/components/AppAuthProvider";
import { hasClerkConfigured } from "@/lib/auth";
import "./globals.css";

const fraunces = Fraunces({
  subsets: ["latin"],
  weight: ["500", "600", "700"],
  style: ["normal", "italic"],
  variable: "--font-fraunces",
  display: "swap",
});

const plusJakarta = Plus_Jakarta_Sans({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-jakarta",
  display: "swap",
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  weight: ["500", "600", "700"],
  variable: "--font-jetbrains",
  display: "swap",
});

const notoDevanagari = Noto_Sans_Devanagari({
  subsets: ["devanagari"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-devanagari",
  display: "swap",
  preload: false,
});

const notoTamil = Noto_Sans_Tamil({
  subsets: ["tamil"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-tamil",
  display: "swap",
  preload: false,
});

export const metadata: Metadata = {
  title: "BolKeKaro — Bol do. 2 minute mein shuru.",
  description:
    "Turn a messy Hinglish or Indian-language voice excuse into one 2-minute first step, a ready draft, and a spoken nudge using 8 Sarvam AI APIs.",
};

export const dynamic = "force-dynamic";

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const clerkPk = hasClerkConfigured()
    ? process.env["NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY"]?.trim() ?? ""
    : "";
  return (
    <html
      lang="en"
      className={`${fraunces.variable} ${plusJakarta.variable} ${jetbrainsMono.variable} ${notoDevanagari.variable} ${notoTamil.variable}`}
    >
      <body>
        <AppAuthProvider publishableKey={clerkPk}>{children}</AppAuthProvider>
      </body>
    </html>
  );
}
