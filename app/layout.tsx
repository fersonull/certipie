import type { Metadata, Viewport } from "next";
import { Gloock, Hanken_Grotesk } from "next/font/google";
import "@/components/arc/foundation.css";
import "./globals.css";

const text = Hanken_Grotesk({ variable: "--font-text", subsets: ["latin", "latin-ext"] });
const serif = Gloock({ variable: "--font-serif", subsets: ["latin", "latin-ext"], weight: "400" });

export const metadata: Metadata = {
  title: "certipie. Certificates from Excel",
  applicationName: "certipie.",
  description: "Place tags on your certificate design and generate one PDF for everyone in your spreadsheet.",
};
export const viewport: Viewport = { width: "device-width", initialScale: 1, viewportFit: "cover" };

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${text.variable} ${serif.variable}`}>
      <body>{children}</body>
    </html>
  );
}
