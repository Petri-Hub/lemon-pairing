import { describe, expect, it } from 'vitest';
import {
  defaultToolPolicy,
  isToolAllowed,
  STUDIO_TOOL_DENYLIST,
} from '../src/policy';

describe('tool policy', () => {
  it('allows a read-only playtest tool', () => {
    expect(isToolAllowed('screen_capture')).toBe(true);
    expect(isToolAllowed('start_stop_play')).toBe(true);
  });

  it('refuses every denied tool even if it were added to the allowlist', () => {
    for (const tool of STUDIO_TOOL_DENYLIST) {
      expect(
        isToolAllowed(tool, { allow: [tool], deny: STUDIO_TOOL_DENYLIST }),
      ).toBe(false);
    }
  });

  it('refuses a tool that nobody listed', () => {
    expect(isToolAllowed('install_plugin')).toBe(false);
  });

  it('refuses an empty or oversized name', () => {
    expect(isToolAllowed('')).toBe(false);
    expect(isToolAllowed('x'.repeat(129))).toBe(false);
  });

  it('keeps the default policy free of overlap', () => {
    const overlap = defaultToolPolicy.allow.filter((tool) =>
      defaultToolPolicy.deny.includes(tool),
    );
    expect(overlap).toEqual([]);
  });
});
