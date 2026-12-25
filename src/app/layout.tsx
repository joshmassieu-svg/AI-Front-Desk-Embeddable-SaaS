import type { Metadata } from 'next';
import './globals.css';
import { Providers } from '@/components/providers';
import { Analytics } from '@vercel/analytics/react';
import Script from 'next/script';

export const metadata: Metadata = {
  title: 'Flowdexx — Turn Website Visitors Into Customers with AI',
  description: 'Flowdexx AI Ask Bar answers visitor questions, understands intent, qualifies leads, and guides website visitors toward conversion.',
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <head>
        <Script
          src="https://www.googletagmanager.com/gtag/js?id=G-X1T90VR04E"
          strategy="afterInteractive"
        />
        <Script id="google-analytics" strategy="afterInteractive">
          {`
            window.dataLayer = window.dataLayer || [];
            function gtag(){dataLayer.push(arguments);}
            gtag('js', new Date());
            gtag('config', 'G-X1T90VR04E');
          `}
        </Script>
        <Script
          src="https://assets.endorsely.com/endorsely.js"
          data-endorsely="a8aa5756-c269-409e-81f8-41393f8f215f"
          strategy="afterInteractive"
        />
        <Script
          id="hs-script-loader"
          src="https://js-na3.hs-scripts.com/343667773.js"
          strategy="afterInteractive"
          async
          defer
        />
        <Script id="microsoft-clarity" strategy="afterInteractive">
          {`
            (function(c,l,a,r,i,t,y){
              c[a]=c[a]||function(){(c[a].q=c[a].q||[]).push(arguments)};
              t=l.createElement(r);t.async=1;t.src="https://www.clarity.ms/tag/"+i;
              y=l.getElementsByTagName(r)[0];y.parentNode.insertBefore(t,y);
            })(window, document, "clarity", "script", "yvcf3cspl2");
          `}
        </Script>
        <Script id="reddit-pixel" strategy="afterInteractive">
          {`
            !function(w,d){if(!w.rdt){var p=w.rdt=function(){p.sendEvent?p.sendEvent.apply(p,arguments):p.callQueue.push(arguments)};p.callQueue=[];var t=d.createElement("script");t.src="https://www.redditstatic.com/ads/pixel.js",t.async=!0;var s=d.getElementsByTagName("script")[0];s.parentNode.insertBefore(t,s)}}(window,document);
            rdt('init', 'a2_jj29lia5773v');
            rdt('track', 'PageVisit');
          `}
        </Script>
      </head>
      <body className="bg-[#FAF8F5] text-stone-900 min-h-screen antialiased selection:bg-rose-100 selection:text-rose-950">
        <Providers>{children}</Providers>
        <Analytics />
      </body>
    </html>
  );
}



