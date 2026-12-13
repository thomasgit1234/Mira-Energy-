import type { Metadata } from "next";
import { AppHeader } from "@/components/AppHeader";
import "./globals.css";

export const metadata: Metadata = { title: "Mira Énergie", description: "Aide à la conformité au décret tertiaire" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="fr">
      <body>
        <div className="app-shell">
          <AppHeader />
          <div id="contenu" className="app-main">{children}</div>
        </div>
      </body>
    </html>
  );
}
