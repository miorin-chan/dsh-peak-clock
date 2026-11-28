import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';

const bundle = readFileSync(new URL('../client.js', import.meta.url), 'utf8');
const id = 'dsh-peak-clock';
const slot = 'sidebar.footer.action';

type Translate = (key: string) => string;
type Session = { id: string; retainedBy: { mainView: number }; running?: boolean };
type Status = { running: boolean };
type Hook<T> = <R>(select: (snapshot: T) => R) => R;
type Props = {
  wide?: boolean;
  t?: Translate;
  usePanelInfo?: Hook<{ activePanelId: string | null }>;
  useSessions?: Hook<{ byId: Record<string, Session> }>;
  useSessionStatus?: Hook<Map<string, Status> | Record<string, Status>>;
};
type Rendered = string | null | { props: Record<string, unknown>; children: Rendered[] };
type Pill = (props: Props) => Exclude<Rendered, string | null>;
type Cleanup = () => void;
type Dictionaries = Record<string, Record<string, string>>;
type Context = {
  effect: (setup: () => Cleanup) => void;
  locale: { register: (namespace: string, dictionaries: Dictionaries) => Cleanup };
  slots: { inject: (name: string, register: () => void) => void;
    register: (options: Record<string, unknown>, component: Pill) => void };
};
type Plugin = { inject: string[]; apply: (ctx: Context) => void };
type Spec = { id: string; factory: (require: (name: string) => unknown) => Plugin };

function fixture() {
  let now = 0;
  let loaded: Spec | undefined;
  let pill: Pill | undefined;
  let locales: Dictionaries | undefined;
  let styleCount = 0;
  const intervals = new Set<number>();
  const effects: Cleanup[] = [];
  class Clock extends Date { static now() { return now; } }
  const react = {
    createElement: (_type: string, props: Record<string, unknown>, ...children: Rendered[]) => ({ props, children }),
    useState: (initial: number) => [initial, () => {}],
    useEffect: (setup: () => Cleanup) => { effects.push(setup()); },
  };
  runInNewContext(bundle, {
    Date: Clock,
    setInterval: (_callback: () => void, delay: number) => {
      assert.equal(delay, 1000);
      const timer = intervals.size + 1;
      intervals.add(timer);
      return timer;
    },
    clearInterval: (timer: number) => intervals.delete(timer),
    window: { __ModuleLoader__: { load: (spec: Spec) => { loaded = spec; } } },
    document: {
      createElement: (tag: string) => {
        assert.equal(tag, 'style');
        return { dataset: {}, remove: () => { styleCount--; } };
      },
      head: { appendChild: () => { styleCount++; } },
    },
  });
  assert.ok(loaded);
  assert.equal(loaded.id, '@miorin/dsh-peak-clock');
  const plugin = loaded.factory(name => {
    assert.equal(name, 'react');
    return react;
  });
  assert.deepEqual(Array.from(plugin.inject), ['slots', 'locale']);
  assert.equal(styleCount, 0, 'factory does not mount styles');
  plugin.apply({
    effect: setup => { effects.push(setup()); },
    locale: { register: (namespace, dictionaries) => {
      assert.equal(namespace, id);
      locales = dictionaries;
      return () => { locales = undefined; };
    } },
    slots: {
      inject: (name, register) => { assert.equal(name, slot); register(); },
      register: (options, component) => {
        assert.deepEqual({ ...options }, { name: slot, id, order: 190, locale: id });
        pill = component;
      },
    },
  });
  assert.ok(pill);
  assert.deepEqual(Object.keys(locales ?? {}).sort(), ['de', 'en', 'es', 'fr', 'ja', 'pt', 'ru', 'zh']);

  const idle: Props = {
    usePanelInfo: select => select({ activePanelId: null }),
    useSessions: select => select({ byId: { s1: { id: 's1', retainedBy: { mainView: 1 } } } }),
    useSessionStatus: select => select(new Map([['s1', { running: false }]])),
  };
  return {
    render(instant: string, overrides: Props = {}, language = 'zh') {
      now = Date.parse(instant);
      const tree = pill!({ wide: true, t: key => locales?.[language]?.[key] ?? key, ...idle, ...overrides });
      return {
        className: String(tree.props.className), title: tree.props.title,
        ariaLabel: tree.props['aria-label'], text: textOf(tree).trim(),
      };
    },
    resources: () => ({ styleCount, intervals: intervals.size, localized: locales !== undefined }),
    dispose: () => { for (const cleanup of effects.splice(0).reverse()) cleanup(); },
  };
}

function textOf(node: Rendered): string {
  if (node === null) return '';
  if (typeof node === 'string') return node;
  return node.children.map(textOf).join('');
}

const cases = [
  ['2026-11-27T23:10:00+08:00', 'valley', '谷时 · 2天9小时后转峰'],
  ['2026-11-30T09:05:00+08:00', 'peak', '峰时 · 2小时55分后转谷'],
  ['2027-01-01T10:00:00+08:00', 'valley', '谷时 · 2天23小时后转峰'],
  ['2027-02-05T10:00:00+08:00', 'valley', '谷时 · 9天23小时后转峰'],
  ['2027-02-14T10:00:00+08:00', 'valley', '谷时 · 23小时0分后转峰'],
  ['2027-02-15T09:30:00+08:00', 'peak', '峰时 · 2小时30分后转谷'],
  ['2027-09-15T10:00:00+08:00', 'valley', '谷时 · 23小时0分后转峰'],
  ['2027-10-01T10:00:00+08:00', 'valley', '谷时 · 6天23小时后转峰'],
  ['2028-01-03T10:00:00+08:00', 'muted', '节假日表未覆盖 2028'],
] as const;

for (const [instant, tone, text] of cases) {
  test(`renders ${tone} at ${instant}`, () => {
    const clock = fixture();
    const rendered = clock.render(instant);
    assert.ok(rendered.className.includes(`dsh-pkc-${tone}`));
    assert.equal(rendered.text, text);
    clock.dispose();
  });
}

const peak = '2027-03-02T10:00:00+08:00';
test('only the visible running conversation mutes the pill', () => {
  const clock = fixture();
  const busy: Props = { useSessionStatus: select => select({ s1: { running: true } }) };
  const running = clock.render(peak, busy);
  const idle = clock.render(peak);
  const panel = clock.render(peak, { ...busy, usePanelInfo: select => select({ activePanelId: 'settings' }) });
  assert.match(running.className, /dsh-pkc-muted/);
  assert.match(idle.className, /dsh-pkc-peak/);
  assert.match(panel.className, /dsh-pkc-peak/);
  assert.equal(running.text, idle.text);
  clock.dispose();
});

test('the rail keeps an accessible caption without visible text', () => {
  const clock = fixture();
  const rail = clock.render(peak, { wide: false });
  assert.match(rail.className, /dsh-pkc-rail/);
  assert.equal(rail.text, '');
  assert.equal(rail.ariaLabel, rail.title);
  assert.match(String(rail.title), /峰时.*北京时间/);
  clock.dispose();
});

test('localizes the countdown and uncovered-year message', () => {
  const clock = fixture();
  assert.equal(clock.render(peak, {}, 'en').text, 'peak · 2h 0m to off-peak');
  assert.equal(clock.render(peak, {}, 'fr').text, 'heures pleines · 2 h 0 min avant les heures creuses');
  assert.equal(clock.render('2028-01-03T10:00:00+08:00', {}, 'en').text, 'no holiday table for 2028');
  clock.dispose();
});

test('disposes mounted style, locale, and interval', () => {
  const clock = fixture();
  clock.render(peak);
  assert.deepEqual(clock.resources(), { styleCount: 1, intervals: 1, localized: true });
  clock.dispose();
  assert.deepEqual(clock.resources(), { styleCount: 0, intervals: 0, localized: false });
});
