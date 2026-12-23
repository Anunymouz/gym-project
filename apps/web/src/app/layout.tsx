import type { Metadata, Viewport } from 'next';
import localFont from 'next/font/local';
import { sidebarBootScript } from '@/lib/sidebar';
import './globals.css';

// The member app's fonts, self-hosted (SIL OFL): no third-party font requests, works with a strict CSP.
const archivo = localFont({
  src: [
    { path: './fonts/archivo-400.woff2', weight: '400', style: 'normal' },
    { path: './fonts/archivo-500.woff2', weight: '500', style: 'normal' },
    { path: './fonts/archivo-600.woff2', weight: '600', style: 'normal' },
    { path: './fonts/archivo-700.woff2', weight: '700', style: 'normal' },
  ],
  variable: '--font-archivo',
  display: 'swap',
});
const bigShoulders = localFont({ src: './fonts/big-shoulders-800.woff2', weight: '800', variable: '--font-big-shoulders', display: 'swap' });

export const metadata: Metadata = {
  title: { default: 'BGYM for business', template: '%s · BGYM' },
  description: 'Dashboards for BGYM gyms, trainers, store partners and the BGYM team.',
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  themeColor: '#121212',
};

export default function RootLayout({ children }: LayoutProps<'/'>) {
  return (
    // The boot script may set data-sidebar before React loads, hence suppressHydrationWarning.
    <html lang="en-GH" className={`${archivo.variable} ${bigShoulders.variable} h-full antialiased`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: sidebarBootScript }} />
      </head>
      <body className="min-h-full font-sans">{children}</body>
    </html>
  );
}
