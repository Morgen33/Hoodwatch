import type { Metadata } from "next";
import { GeistSans } from "geist/font/sans";
import { GeistMono } from "geist/font/mono";
import "./globals.css";

const geistSans = GeistSans;
const geistMono = GeistMono;

export const metadata: Metadata = {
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
    <html lang="en" className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}>
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
