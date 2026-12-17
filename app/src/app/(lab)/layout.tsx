import { type ReactNode } from 'react';
import type { Viewport } from 'next';
import '../app/shell/shell.css';
import '../app/shell/organic-ui.css';
import '../app/app-viewport.css';
import '../app/app-brand.css';
import './payment/payment.css';

export const viewport: Viewport = { width: 'device-width', initialScale: 1, viewportFit: 'cover' };

export default function AppLayout({ children }: { children: ReactNode }) {
  return <div id="contributions-app">{children}</div>;
}
