import type { Metadata } from "next";
import { Poppins } from "next/font/google";
import { Suspense } from "react";
import "./globals.css";
import { MenuCloser } from "./menu-closer";
import { UserBar } from "./user-bar";

const poppins = Poppins({
  variable: "--font-poppins",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
});

const THEME_SCRIPT = `try{var t=localStorage.getItem("veel-theme");if(t==="dark"||t==="light")document.documentElement.dataset.theme=t}catch(e){}`;

export const metadata: Metadata = {
  title: "Prospect report",
  description: "Instagram prospecting for the sales team",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" data-theme="light" className={`${poppins.variable} h-full antialiased`} suppressHydrationWarning>
      <head>
        {/* Apply the saved theme before first paint, so dark mode doesn't flash. */}
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
      </head>
      <body className="flex min-h-full flex-col text-[15px] leading-relaxed">
        <Suspense>
          <UserBar />
        </Suspense>
        {children}
        <MenuCloser />
      </body>
    </html>
  );
}
