import type { Metadata } from 'next';
import { Noto_Sans_Thai } from 'next/font/google';
import { Toaster } from 'react-hot-toast';
import './globals.css';

const notoSansThai = Noto_Sans_Thai({
  subsets: ['thai', 'latin'],
  weight: ['300', '400', '500', '600', '700'],
});

export const metadata: Metadata = {
  title: 'ระบบประมูลรังนกออนไลน์ | Bird\'s Nest Auction',
  description: 'ระบบประมูลรังนกออนไลน์และการบริหารจัดการตลาดกลางแบบครบวงจร',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="th">
      <body className={notoSansThai.className}>
        {children}
        <Toaster position="top-right" />
      </body>
    </html>
  );
}
