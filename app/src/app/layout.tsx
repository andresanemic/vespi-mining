import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'Vespi Mining',
  description: 'Three-signature mining certifications on Stellar.',
  robots: { index: false, follow: false },
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en" data-theme="light" suppressHydrationWarning><head>
    <script dangerouslySetInnerHTML={{__html:"try{var t=localStorage.getItem('vespi-theme');document.documentElement.dataset.theme=t==='dark'||t!=='light'&&matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light';var q=new URLSearchParams(location.search).get('lang');if(q==='es'||q==='en'){localStorage.setItem('vespi-lang',q);document.cookie='vespi-lang='+q+';path=/;max-age=31536000;samesite=lax';}var g=localStorage.getItem('vespi-lang');document.documentElement.lang=g==='es'||g!=='en'&&/^es\\b/i.test(navigator.languages?.[0]||navigator.language)?'es':'en';}catch(e){}"}} />
    <link rel="preconnect" href="https://fonts.googleapis.com" />
    <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
    <link href="https://fonts.googleapis.com/css2?family=Fraunces:opsz,SOFT,WONK,wght@9..144,100,1,900&family=IBM+Plex+Sans:wght@400;450;500;600&family=JetBrains+Mono:wght@400;500;600&display=swap" rel="stylesheet" />
    <link rel="icon" href="/favicon-dark.png" type="image/png" media="(prefers-color-scheme: light)" />
    <link rel="icon" href="/favicon-white.png" type="image/png" media="(prefers-color-scheme: dark)" />
    <link rel="apple-touch-icon" href="/apple-icon.png" />
  </head><body>{children}</body></html>;
}
