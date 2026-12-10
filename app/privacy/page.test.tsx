import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import PrivacyPage from './page';

describe('Privacy Policy payment copy', () => {
  const html = renderToStaticMarkup(<PrivacyPage />);

  it('does not claim that AutoDine subscription checkout is processed by Cashfree', () => {
    expect(html).toContain('Subscription checkout');
    expect(html).toContain('Not currently available');
    expect(html).toContain('no payment processor is enabled');
    expect(html).toContain('no provider is currently enabled');
    expect(html).not.toContain('Processed via Cashfree');
    expect(html).not.toContain('payment processing are handled by');
  });
});
