import "./globals.css";
import { Lora, Plus_Jakarta_Sans } from "next/font/google";

const lora = Lora({
  subsets: ["latin"],
  weight: ["500", "600", "700"],
  variable: "--font-serif",
});

const jakarta = Plus_Jakarta_Sans({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-sans",
});

export const metadata = {
  title: "Saar — Finish the books you buy",
  description: "A calm, warm reading companion for adults in India.",
};

export default function RootLayout({ children }) {
  return (
    <html lang="en" className={`${lora.variable} ${jakarta.variable}`}>
      <body>{children}</body>
    </html>
  );
}
