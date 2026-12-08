import { describe, expect, it } from 'vitest';
import { portalCss } from './portal-ui';

describe('portalCss', () => {
  it('syncs dark and light palette tokens with @bini59/design v0.3.1', () => {
    const css = portalCss();
    // Palette scale
    expect(css).toContain('--grey-100:#f2f4f6');
    expect(css).toContain('--grey-950:#101216');
    expect(css).toContain('--blue-400:#4593fc');
    expect(css).toContain('--blue-700:#1b64da');
    // Dark theme surfaces & semantic tokens
    expect(css).toContain(":root,:root[data-theme='dark']");
    expect(css).toContain('--bg:var(--grey-950)');
    expect(css).toContain('--panel:#1b1e24');
    expect(css).toContain('--panel-2:#242830');
    expect(css).toContain('--border:#2a2f38');
    expect(css).toContain('--accent:var(--blue-400)');
    expect(css).toContain('--warn-soft:color-mix(in srgb,var(--warn) 15%,transparent)');
    expect(css).toContain('--shadow-card:0 8px 24px rgba(0,0,0,.35)');
    // Light theme surfaces & semantic tokens
    expect(css).toContain(":root[data-theme='light']");
    expect(css).toContain('--bg:var(--grey-100)');
    expect(css).toContain('--panel:#ffffff');
    expect(css).toContain('--panel-2:var(--grey-50)');
    expect(css).toContain('--accent:var(--blue-700)');
    expect(css).toContain('--shadow-card:0 6px 20px rgba(0,0,0,.06)');
  });
});
