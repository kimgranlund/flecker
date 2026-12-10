import type { ReactNode } from 'react';

export const metadata = { title: 'Flecker · Next.js example' };

export default function Layout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body style={{ margin: 0, background: '#000', color: '#ddd', fontFamily: 'system-ui' }}>
        {children}
      </body>
    </html>
  );
}
