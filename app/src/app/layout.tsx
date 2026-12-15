import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'Vespi Mining',
  description: 'Three-signature mining certifications on Stellar.',
  robots: { index: false, follow: false },
};

// The inline script runs before the first paint: theme, then language. The server paints in the language of ?lang=, the
// cookie or the browser; a language saved in this browser whose cookie is gone (cleared, or a year old) would show the
// other language until hydration. So the script writes the cookie back and, if the server painted the other language,
// reloads once with the page hidden, so that only the saved language is ever painted. It reloads only when the cookie
// stuck, and once per tab session, so a browser without cookies never loops.
export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en" data-theme="light" suppressHydrationWarning><head>
    <script dangerouslySetInnerHTML={{__html:"try{var t=localStorage.getItem('vespi-theme');document.documentElement.dataset.theme=t==='dark'||t!=='light'&&matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light';var q=new URLSearchParams(location.search).get('lang');if(q==='es'||q==='en'){localStorage.setItem('vespi-lang',q);document.cookie='vespi-lang='+q+';path=/;max-age=31536000;samesite=lax';}var g=localStorage.getItem('vespi-lang');var n=/^es\\b/i.test(navigator.languages?.[0]||navigator.language)?'es':'en';document.documentElement.lang=g==='es'||g==='en'?g:n;var c=(document.cookie.match(/(?:^|; *)vespi-lang=(es|en)(?:;|$)/)||[])[1];if((g==='es'||g==='en')&&c!==g){document.cookie='vespi-lang='+g+';path=/;max-age=31536000;samesite=lax';if((c||n)!==g&&document.cookie.indexOf('vespi-lang='+g)>-1&&!sessionStorage.getItem('vespi-lang-recarga')){sessionStorage.setItem('vespi-lang-recarga','1');document.documentElement.style.visibility='hidden';location.replace(location.href);}}else sessionStorage.removeItem('vespi-lang-recarga');}catch(e){}"}} />
    <link rel="preconnect" href="https://fonts.googleapis.com" />
    <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
    <link href="https://fonts.googleapis.com/css2?family=Fraunces:opsz,SOFT,WONK,wght@9..144,100,1,900&family=IBM+Plex+Sans:wght@400;450;500;600&family=JetBrains+Mono:wght@400;500;600&display=swap" rel="stylesheet" />
    <link rel="icon" href="/favicon-dark.png" type="image/png" media="(prefers-color-scheme: light)" />
    <link rel="icon" href="/favicon-white.png" type="image/png" media="(prefers-color-scheme: dark)" />
    <link rel="apple-touch-icon" href="/apple-icon.png" />
  </head><body>{children}</body></html>;
}
