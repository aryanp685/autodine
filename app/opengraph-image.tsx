import { ImageResponse } from 'next/og';

/**
 * The social share image (1200x630), generated at build time.
 *
 * The layout's metadata sets no `openGraph.images`, so without this file
 * shares fall back to whatever a platform scrapes from the page -- usually
 * nothing. This renders the brand name and the one-line product description
 * on the same cream the app uses (--p-paper), so a shared link looks like
 * the product instead of a blank card.
 */
export const alt = 'AutoDine — QR ordering and restaurant management for Indian restaurants';
export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';

export default function OpengraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: '#FBF6EE',
          fontFamily: 'system-ui, -apple-system, sans-serif',
          padding: '80px',
        }}
      >
        <div
          style={{
            width: '96px',
            height: '8px',
            borderRadius: '4px',
            backgroundColor: '#C2410C',
            marginBottom: '36px',
          }}
        />
        <div
          style={{
            fontSize: '110px',
            fontWeight: 700,
            letterSpacing: '-3px',
            color: '#112B22',
            lineHeight: 1,
          }}
        >
          AutoDine
        </div>
        <div
          style={{
            marginTop: '28px',
            fontSize: '38px',
            color: '#42524A',
            textAlign: 'center',
            maxWidth: '900px',
            lineHeight: 1.35,
          }}
        >
          QR ordering and restaurant management for Indian restaurants
        </div>
        <div
          style={{
            marginTop: '44px',
            fontSize: '26px',
            fontWeight: 600,
            color: '#C2410C',
            letterSpacing: '2px',
          }}
        >
          SCAN · ORDER · ENJOY
        </div>
      </div>
    ),
    { ...size },
  );
}
