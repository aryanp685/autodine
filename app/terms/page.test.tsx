import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import TermsPage from './page';

describe('Terms of Service billing copy', () => {
  const html = renderToStaticMarkup(<TermsPage />);

  it('labels plan prices as reference-only while paid checkout is unavailable', () => {
    expect(html).toContain('Reference only · checkout unavailable');
    expect(html).toContain('Paid online checkout is currently unavailable');
    expect(html).toContain('these figures are not a checkout offer');
    expect(html).not.toContain('Cashfree Payments');
  });

  it('states the one-time, no-auto-renew policy and does not promise a recurring charge', () => {
    expect(html).toContain('each paid period will require a separate customer-authorized');
    expect(html).toContain('no future period will be charged automatically');
    expect(html).toContain('no subscription payment is taken');
    expect(html).not.toContain('recurring mandate/auto-renewal');
  });
});
