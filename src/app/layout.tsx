import type { Metadata } from "next";
import { Inter, JetBrains_Mono } from "next/font/google";
import { ClerkProvider } from "@clerk/nextjs";
import { Splash } from "@/components/splash";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { Nav } from "@/components/nav";
import { needsOnboarding } from "@/lib/current-user";
import "./globals.css";

const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
});

const jetbrainsMono = JetBrains_Mono({
  variable: "--font-jetbrains-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "OXYGEN",
  description: "Assessment-driven profiles and groups",
};

export default async function RootLayout({ children }: LayoutProps<"/">) {
  // New accounts (invited or added by an admin) must finish the onboarding form before using the app.
  const path = (await headers()).get("x-pathname") ?? "";
  const exempt = ["/onboarding", "/sign-in", "/sign-up", "/api"].some((p) => path.startsWith(p));
  if (!exempt && (await needsOnboarding())) redirect("/onboarding");

  return (
    <html
      lang="en"
      className={`${inter.variable} ${jetbrainsMono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">
        <ClerkProvider signInFallbackRedirectUrl="/landing" signUpFallbackRedirectUrl="/landing">
          <Splash />
          <div className="app-shell">
            <Nav />
            <div className="app-content">{children}</div>
          </div>
        </ClerkProvider>
      </body>
    </html>
  );
}
