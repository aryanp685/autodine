// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import { SettingsJumpRail } from './SettingsIndex';

it('updates the mobile section chip without scrolling the page back to the rail', () => {
  const host = document.createElement('div');
  const section = document.createElement('section');
  section.id = 'settings-printers';
  document.body.append(host, section);
  const root = createRoot(host);
  const original = HTMLElement.prototype.scrollIntoView;
  const scroll = vi.fn();
  HTMLElement.prototype.scrollIntoView = scroll;
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  try {
    act(() => root.render(<SettingsJumpRail sections={[{ id: section.id, label: 'Printing' }]} />));
    expect(host.querySelector('[aria-current="true"]')?.textContent).toContain('Printing');
    expect(scroll).not.toHaveBeenCalled();
  } finally {
    act(() => root.unmount());
    HTMLElement.prototype.scrollIntoView = original;
    vi.unstubAllGlobals();
    host.remove();
    section.remove();
  }
});
