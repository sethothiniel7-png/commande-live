import './globals.css';
import type { Metadata, Viewport } from 'next';
import { Inter, Space_Grotesk } from 'next/font/google';

const inter = Inter({ subsets: ['latin'], variable: '--font-sans' });
const spaceGrotesk = Space_Grotesk({ subsets: ['latin'], variable: '--font-display' });

export const metadata: Metadata = {
  title: 'LiveShop',
  description: 'Les commandes de vos lives, notées et suivies jusqu’à la livraison.',
};

export const viewport: Viewport = {
  themeColor: '#17141C',
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="fr" className={`${inter.variable} ${spaceGrotesk.variable}`}>
      <body className="bg-ls-bg font-sans text-ls-ink antialiased">{children}</body>
    </html>
  );
}
