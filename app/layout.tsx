import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: 'RestVault Auth',
  description: 'Inspectable sign-up and sign-in for RestVault: bcrypt, JWT sessions, live security probes',
}

// Applies the saved theme before the first paint, so light mode never flashes dark.
const themeScript = `try{if(localStorage.getItem("restvault_theme")==="light")document.documentElement.dataset.theme="light"}catch(e){}`;

export default function RootLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body>{children}</body>
    </html>
  )
}
