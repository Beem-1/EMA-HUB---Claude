import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import Sidebar from "@/components/Sidebar/Sidebar";
import AuthGate from "@/components/AuthGate/AuthGate";
import { StudyProvider } from "@/components/StudyContext/StudyContext";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "EMA Dashboard",
  description: "Researcher web dashboard for EMA Study Platform",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={`${geistSans.variable} ${geistMono.variable}`}>
      <body>
        <AuthGate>
          <StudyProvider>
            <div style={{ display: 'flex', minHeight: '100vh' }}>
              <Sidebar />
              <main style={{ flex: 1, marginLeft: '260px', padding: '2rem' }}>
                {children}
              </main>
            </div>
          </StudyProvider>
        </AuthGate>
      </body>
    </html>
  );
}

