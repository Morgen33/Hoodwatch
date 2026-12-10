import type { Metadata } from "next";
import { GeistMono } from "geist/font/mono";
import { Fraunces, Manrope } from "next/font/google";
import "./globals.css";

// HER ERA's type: Fraunces for display, Manrope for everything else.
const fraunces = Fraunces({ subsets: ["latin"], variable: "--font-fraunces", style: ["normal", "italic"], axes: ["opsz", "SOFT"] });
const manrope = Manrope({ subsets: ["latin"], variable: "--font-manrope" });
const geistMono = GeistMono;

export const metadata: Metadata = {
  metadataBase: new URL("https://tappedin.fun"),
  title: "Tapped In: see who's reacting in your X Spaces",
  description: "Count every reaction in your X Spaces by account: top supporters, fair giveaways, recaps and sponsor reports.",
  applicationName: "Tapped In",
  openGraph: {
    siteName: "Tapped In",
    title: "Tapped In: see who's reacting in your X Spaces",
    description: "Count every reaction in your X Spaces by account: top supporters, fair giveaways, recaps and sponsor reports.",
  },
  twitter: {
    card: "summary_large_image",
    title: "Tapped In: see who's reacting in your X Spaces",
    description: "Count every reaction in your X Spaces by account: top supporters, fair giveaways, recaps and sponsor reports.",
  },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${fraunces.variable} ${manrope.variable} ${geistMono.variable} h-full antialiased`}>
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
