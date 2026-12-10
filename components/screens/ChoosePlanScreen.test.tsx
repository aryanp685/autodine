import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { ChoosePlanScreen } from './ChoosePlanScreen';

function render(props: Partial<Parameters<typeof ChoosePlanScreen>[0]> = {}) {
  return renderToStaticMarkup(
    <ChoosePlanScreen
      restaurantName="Saffron & Smoke"
      plan="professional"
      daysRemaining={0}
      isOwner
      providerMode={null}
      {...props}
    />,
  );
}

describe('choose-plan screen', () => {
  it('keeps choices non-interactive while checkout is unavailable', () => {
    const html = render();

    expect(html).not.toContain('<button');
    expect(html).toContain('aria-disabled="true"');
    expect(html).toContain('Online checkout is not available');
    expect(html).toContain('no payment is taken');
  });

  it('does not make plan cards interactive for a non-owner, even with a provider', () => {
    const html = render({ isOwner: false, providerMode: 'live' });

    expect(html).not.toContain('<button');
    expect(html).toContain('Only the account owner can choose or activate a plan');
  });

  it('offers owner-only handoff controls when a provider is configured', () => {
    const html = render({ providerMode: 'live' });

    expect(html.match(/<button/g)).toHaveLength(3);
    expect(html).toContain('data-plan="starter"');
    expect(html).toContain('data-plan="professional"');
    expect(html).toContain('data-plan="business"');
  });

  it('explains the trial outlet allowance separately from paid Professional', () => {
    const html = render();

    expect(html).toContain('The trial has the Professional live feature set and allows up to four outlets');
    expect(html).toContain('paid Professional allows up to two');
  });
});
