import type { Metadata, Viewport } from "next";
import "./globals.css";
import "leaflet/dist/leaflet.css";
import { AppProviders } from "@/shared/providers/app-providers";

export const metadata: Metadata = {
  title: {
    default: "CropDirect — Crop selling, made clear",
    template: "%s · CropDirect",
  },
  description:
    "CropDirect helps mango managers track puhunan, compare true net profit, and lock in fair deals with verified buyers.",
  applicationName: "CropDirect",
};

export const viewport: Viewport = {
  themeColor: "#15803d",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className="h-full">
      <body className="flex min-h-full flex-col">
        <AppProviders>{children}</AppProviders>
      </body>
    </html>
  );
}
