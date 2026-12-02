import type { Metadata, Viewport } from "next";
// The two typefaces, as files that ship with the site (installed from npm), so pages never wait on
// another company's font server.
import "@fontsource-variable/figtree";
import "@fontsource-variable/literata";
import "./globals.css";
import { Suspense } from "react";
import { CompareTray } from "@/components/compare";
import { SiteFooter } from "@/components/site-footer";
import { ScrollToTop } from "@/components/scroll-to-top";
import { SiteHeader } from "@/components/site-header";
import { TimeZoneCookie } from "@/components/time-zone-cookie";
import { SITE_DESCRIPTION, SITE_NAME, SITE_TAGLINE } from "@/lib/site";

export const metadata: Metadata = {
  title: {
    default: `${SITE_NAME}: ${SITE_TAGLINE.toLowerCase()}`, // used by pages that don't set their own title
    template: `%s | ${SITE_NAME}`, // a book page titled "Dune" shows "Dune | Endleaf"
  },
  description: SITE_DESCRIPTION,
};

export const viewport: Viewport = { themeColor: "#0b5d66" };

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className="h-full antialiased">
      <body className="flex min-h-full flex-col">
        <SiteHeader />
        {/* Every page puts its content in here; "Skip to the page" in the header jumps to it. */}
        <div id="content" className="flex-1">
          {children}
        </div>
        <SiteFooter />
        {/* The tray reads the current address (to hide itself on /compare). On pages whose address
            holds an ID, that's only known per visit, so it waits inside Suspense instead of blocking. */}
        <Suspense fallback={null}>
          <CompareTray />
        </Suspense>
        <TimeZoneCookie />
        <ScrollToTop />
      </body>
    </html>
  );
}
