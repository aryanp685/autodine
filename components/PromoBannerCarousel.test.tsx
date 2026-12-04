import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { PromoBannerCarousel } from './PromoBannerCarousel';

const sampleSlides = [
  { id: '1', imageUrl: '/img/dishes/paneer-tikka.jpg', title: 'Live Tandoor', subtitle: 'Fresh off the charcoal' },
  { id: '2', imageUrl: '/img/dishes/butter-chicken.jpg' },
  { id: '3', imageUrl: '/img/dishes/hyderabadi-chicken-biryani.jpg', title: 'Royal Biryani' },
  { id: '4', imageUrl: '/img/restaurant-interior-light.jpg' },
  { id: '5', imageUrl: '/img/dishes/garlic-naan.jpg', title: 'Ignored fifth slide' },
];

describe('PromoBannerCarousel', () => {
  it('renders nothing when there are zero slides', () => {
    expect(renderToStaticMarkup(<PromoBannerCarousel slides={[]} />)).toBe('');
  });

  it('renders a single static slide with no dots or prev/next controls', () => {
    const html = renderToStaticMarkup(<PromoBannerCarousel slides={[sampleSlides[0]]} />);
    expect(html).toContain('data-promo-carousel=""');
    expect(html).toContain('data-slide-count="1"');
    expect(html).toContain('Live Tandoor');
    expect(html).toContain('Fresh off the charcoal');
    expect(html).not.toContain('data-promo-dots');
    expect(html).not.toContain('Previous banner');
    expect(html).not.toContain('Next banner');
  });

  it('omits overlay scrim when a slide has no title or subtitle', () => {
    const html = renderToStaticMarkup(<PromoBannerCarousel slides={[sampleSlides[1]]} />);
    expect(html).toContain('data-promo-carousel=""');
    expect(html).not.toContain('bg-linear-to-t');
  });

  it('caps at 4 slides and renders matching tablist dots', () => {
    const html = renderToStaticMarkup(<PromoBannerCarousel slides={sampleSlides} />);
    expect(html).toContain('data-slide-count="4"');
    expect(html).toContain('data-promo-dots=""');
    expect(html).toContain('Show banner 1');
    expect(html).toContain('Show banner 4');
    expect(html).not.toContain('Show banner 5');
    expect(html).not.toContain('Ignored fifth slide');
  });
});
