import { describe, it, expect } from 'vitest';
import { storyPointsByModule } from './throughput';

const F = { sp: 'customfield_10023', module: 'customfield_10746' };
const iss = (sp, mod, done) => ({ key: 'X', fields: { [F.sp]: sp, [F.module]: { value: mod }, statusCategory: { key: done ? 'done' : 'indeterminate' } } });

describe('storyPointsByModule', () => {
  it('sums SP and done-SP per module', () => {
    const issues = [iss(5, 'CVI', true), iss(3, 'CVI', false), iss(8, 'MVL', true)];
    const r = storyPointsByModule(issues, F, ['CVI', 'MVL', 'PTF']);
    expect(r).toEqual([
      { module: 'CVI', sp: 8, done: 5 },
      { module: 'MVL', sp: 8, done: 8 },
      { module: 'PTF', sp: 0, done: 0 },
    ]);
  });
  it('ignores unknown modules and missing SP', () => {
    const issues = [iss(undefined, 'CVI', true), iss(2, 'ZZZ', true)];
    const r = storyPointsByModule(issues, F, ['CVI']);
    expect(r).toEqual([{ module: 'CVI', sp: 0, done: 0 }]);
  });
});
