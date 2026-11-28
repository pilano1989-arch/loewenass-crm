import type { Metadata, Viewport } from "next";
import PwaRegister from "./pwa-register";
import "./globals.css";
import "./brand-interface.css";

export const metadata: Metadata = {
  title: "LöwenAss Kundenportal",
  description: "Verträge, Maklermandat, Investmentrechner und persönliche Beratung im geschützten LöwenAss Kundenportal.",
  manifest: "/manifest.webmanifest",
  appleWebApp: { capable: true, title: "LöwenAss", statusBarStyle: "default" },
  icons: { icon: "/loewenass-icon.png", shortcut: "/loewenass-icon.png", apple: "/loewenass-icon.png" },
};
export const viewport: Viewport = { width:"device-width",initialScale:1,viewportFit:"cover",themeColor: "#092e5d", colorScheme: "light" };
export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) { return <html lang="de"><body className="antialiased"><PwaRegister />{children}</body></html>; }
