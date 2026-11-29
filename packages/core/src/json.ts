/**
 * `@awesome-tour/core/json` — tours as data. Store them in a CMS or serve them from your API,
 * validate them against `@awesome-tour/core/schema.json`, and turn them into tour options.
 * Functions can't travel in JSON, so predicates and hooks are referenced by name and supplied
 * through `actions`.
 */
import { anchor } from './anchors';
import { isLocalized } from './localize';
import { byRole, byText, byTour, firstOf } from './locators';
import type {
  AdvanceOn,
  StepContext,
  StepDefinition,
  TargetInput,
  TargetLostPolicy,
  TargetMissingPolicy,
  TourGoal,
  TourOptions,
  TourRules,
} from './types';

/** One way to find an element, as data. */
export type LocatorJSON =
  | string
  | { anchor: string }
  /** `byTour(name)`: `[data-tour="name"]`. */
  | { tour: string }
  /** `byRole(role, { name, exact })`. */
  | { role: string; name?: string; exact?: boolean }
  /** `byText(text, { exact })`. */
  | { text: string; exact?: boolean }
  /** `firstOf(...)`: the first locator that finds something. */
  | { firstOf: LocatorJSON[] };

/** A locator, or an array of them (all highlighted at once). */
export type TargetJSON = LocatorJSON | LocatorJSON[];

export interface AdvanceJSON {
  event?: string;
  target?: TargetJSON;
  signal?: string;
  delay?: number;
  /** Name of an action returning a boolean. */
  when?: string;
  to?: string;
  optional?: boolean;
}

/** Text, or text per locale tag: `{ "en": "Mixer", "pt-BR": "Mixer" }`. */
export type TextJSON = string | Record<string, string>;

export interface StepJSON {
  id: string;
  title?: TextJSON;
  description?: TextJSON;
  target?: TargetJSON | null;
  targetMatch?: 'all' | 'first';
  route?: string;
  side?: 'top' | 'right' | 'bottom' | 'left' | 'start' | 'end';
  align?: 'start' | 'center' | 'end';
  modal?: boolean;
  interactive?: boolean;
  scroll?:
    | boolean
    | { block?: ScrollLogicalPosition; inline?: ScrollLogicalPosition; offset?: number };
  onTargetMissing?: TargetMissingPolicy;
  onTargetLost?: TargetLostPolicy;
  targetTimeout?: number;
  enterTimeout?: number;
  /** Action name: show the step only when it returns true. */
  when?: string;
  /** A step id, `null` to finish, or `{ action }` to decide at runtime. */
  next?: string | null | { action: string };
  /** Action names. */
  beforeEnter?: string;
  afterLeave?: string;
  /** Action returning `false` to keep the user on the step. */
  beforeLeave?: string;
  canNext?: string;
  advanceOn?: AdvanceJSON | AdvanceJSON[];
  meta?: Record<string, unknown>;
}

export interface TourJSON {
  $schema?: string;
  id: string;
  version?: number;
  modal?: boolean;
  layer?: 'blocking' | 'ambient';
  targetTimeout?: number;
  targetMatch?: 'all' | 'first';
  enterTimeout?: number;
  onTargetMissing?: TargetMissingPolicy;
  onTargetLost?: TargetLostPolicy;
  data?: Record<string, unknown>;
  /** The conversion the tour is for. `when` is an action name. */
  goal?: {
    name?: string;
    signal?: string;
    event?: { type: string; target?: TargetJSON };
    route?: string;
    when?: string;
    within?: number;
  };
  rules?: {
    /** Action name. */
    audience?: string;
    schedule?: { startsAt?: string; endsAt?: string };
    frequency?: {
      once?: boolean | 'completed' | 'seen';
      maxShows?: number;
      cooldownMs?: number;
      dismissCooldownMs?: number;
      perVersion?: boolean;
    };
    trigger?: {
      route?: string;
      signal?: string;
      event?: { type: string; target?: TargetJSON };
      delay?: number;
      targetVisible?: TargetJSON;
      dwell?: { target: TargetJSON; ms?: number };
      idle?: number;
      rageClick?: { target?: TargetJSON; clicks?: number; within?: number };
      repeat?: { signal: string; times?: number; within?: number };
    };
    priority?: number;
  };
  steps: StepJSON[];
}

/** The step shape `fromJSON` produces (core fields + the React-rendered ones). */
export type JSONStep = StepDefinition & {
  title?: TextJSON;
  description?: TextJSON;
  side?: StepJSON['side'];
  align?: StepJSON['align'];
  interactive?: boolean;
};

export type TourAction = (ctx: StepContext | { data: any }) => unknown;

export interface FromJSONOptions
  extends Partial<Omit<TourOptions<JSONStep>, 'id' | 'steps' | 'rules'>> {
  /** Functions referenced by name from the JSON (`when`, `next`, `audience`, hooks). */
  actions?: Record<string, TourAction>;
}

const isObj = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

/** Validate a tour document. Returns human-readable problems; empty means valid. */
export function validateTourJSON(json: unknown, actions: Record<string, unknown> = {}): string[] {
  const errors: string[] = [];
  if (!isObj(json)) return ['tour must be an object'];
  if (typeof json.id !== 'string' || !json.id) errors.push('tour.id must be a non-empty string');
  if (!Array.isArray(json.steps) || json.steps.length === 0) {
    errors.push('tour.steps must be a non-empty array');
    return errors;
  }
  const ids = new Set<string>();
  const oneOf = (path: string, value: unknown, allowed: readonly unknown[]) => {
    if (value !== undefined && !allowed.includes(value)) {
      errors.push(`${path} must be one of ${allowed.map((a) => JSON.stringify(a)).join(', ')}`);
    }
  };
  const checkLocator = (path: string, value: unknown): void => {
    if (typeof value === 'string') return;
    if (!isObj(value)) {
      errors.push(`${path} must be a selector string or a locator object`);
      return;
    }
    if (typeof value.anchor === 'string' || typeof value.tour === 'string') return;
    if (typeof value.role === 'string') return;
    if (typeof value.text === 'string') return;
    if (Array.isArray(value.firstOf)) {
      value.firstOf.forEach((v: unknown, k: number) => {
        checkLocator(`${path}.firstOf[${k}]`, v);
      });
      return;
    }
    errors.push(`${path} must have one of: anchor, tour, role, text, firstOf`);
  };
  const checkTarget = (path: string, value: unknown) => {
    if (value == null) return;
    if (Array.isArray(value)) {
      value.forEach((v, k) => {
        checkLocator(`${path}[${k}]`, v);
      });
    } else checkLocator(path, value);
  };
  const checkText = (path: string, value: unknown) => {
    if (value === undefined || typeof value === 'string') return;
    if (isLocalized(value) && Object.values(value).every((v) => typeof v === 'string')) return;
    errors.push(`${path} must be a string or an object of locale tags to strings`);
  };
  const needAction = (path: string, name: unknown) => {
    if (name === undefined) return;
    if (typeof name !== 'string') errors.push(`${path} must be an action name (string)`);
    else if (!(name in actions)) errors.push(`${path}: unknown action "${name}"`);
  };
  json.steps.forEach((step: unknown, i: number) => {
    const at = `steps[${i}]`;
    if (!isObj(step)) {
      errors.push(`${at} must be an object`);
      return;
    }
    if (typeof step.id !== 'string' || !step.id) errors.push(`${at}.id must be a non-empty string`);
    else if (ids.has(step.id)) errors.push(`${at}.id "${step.id}" is duplicated`);
    else ids.add(step.id);
    needAction(`${at}.when`, step.when);
    needAction(`${at}.beforeEnter`, step.beforeEnter);
    needAction(`${at}.afterLeave`, step.afterLeave);
    needAction(`${at}.canNext`, step.canNext);
    needAction(`${at}.beforeLeave`, step.beforeLeave);
    checkText(`${at}.title`, step.title);
    checkText(`${at}.description`, step.description);
    oneOf(`${at}.side`, step.side, ['top', 'right', 'bottom', 'left', 'start', 'end']);
    oneOf(`${at}.align`, step.align, ['start', 'center', 'end']);
    oneOf(`${at}.onTargetMissing`, step.onTargetMissing, ['wait', 'skip', 'center', 'error']);
    oneOf(`${at}.onTargetLost`, step.onTargetLost, ['reresolve', 'center', 'close']);
    oneOf(`${at}.targetMatch`, step.targetMatch, ['all', 'first']);
    checkTarget(`${at}.target`, step.target);
    if (isObj(step.next)) needAction(`${at}.next.action`, step.next.action);
    const rules = step.advanceOn === undefined ? [] : [step.advanceOn].flat();
    rules.forEach((r, j) => {
      if (isObj(r)) needAction(`${at}.advanceOn[${j}].when`, r.when);
    });
  });
  json.steps.forEach((step: unknown, i: number) => {
    if (!isObj(step)) return;
    if (typeof step.next === 'string' && !ids.has(step.next))
      errors.push(`steps[${i}].next: unknown step "${step.next}"`);
    for (const r of step.advanceOn === undefined ? [] : [step.advanceOn].flat()) {
      if (isObj(r) && typeof r.to === 'string' && !ids.has(r.to))
        errors.push(`steps[${i}].advanceOn.to: unknown step "${r.to}"`);
    }
  });
  oneOf('tour.layer', json.layer, ['blocking', 'ambient']);
  oneOf('tour.onTargetMissing', json.onTargetMissing, ['wait', 'skip', 'center', 'error']);
  oneOf('tour.onTargetLost', json.onTargetLost, ['reresolve', 'center', 'close']);
  oneOf('tour.targetMatch', json.targetMatch, ['all', 'first']);
  if (isObj(json.rules)) {
    needAction('rules.audience', json.rules.audience);
    if (isObj(json.rules.frequency)) {
      oneOf('rules.frequency.once', json.rules.frequency.once, [true, false, 'completed', 'seen']);
    }
  }
  if (isObj(json.goal)) needAction('goal.when', json.goal.when);
  return errors;
}

function locator(input: LocatorJSON): TargetInput {
  if (typeof input === 'string') return input;
  if ('anchor' in input) return anchor(input.anchor);
  if ('tour' in input) return byTour(input.tour);
  if ('role' in input) {
    return byRole(input.role, {
      ...(input.name !== undefined ? { name: input.name } : {}),
      ...(input.exact !== undefined ? { exact: input.exact } : {}),
    });
  }
  if ('text' in input)
    return byText(input.text, input.exact !== undefined ? { exact: input.exact } : {});
  return firstOf(...input.firstOf.map(locator));
}

function target(input: TargetJSON | null | undefined): TargetInput | null | undefined {
  if (input == null) return input;
  if (Array.isArray(input)) return input.map(locator);
  return locator(input);
}

/**
 * Turn a tour document into options for `createTour`. Throws (with every problem listed) when the
 * document is invalid.
 *
 * @example
 * const doc = await fetch('/api/tours/onboarding').then((r) => r.json());
 * const tour = createTour(fromJSON(doc, { actions: { isAdmin: (ctx) => ctx.data.role === 'admin' } }));
 */
export function fromJSON(json: TourJSON, options: FromJSONOptions = {}): TourOptions<JSONStep> {
  const { actions = {}, ...overrides } = options;
  const errors = validateTourJSON(json, actions);
  if (errors.length) {
    throw new Error(`[awesome-tour] Invalid tour JSON:\n- ${errors.join('\n- ')}`);
  }
  const act = <T>(name: string | undefined) => (name ? (actions[name] as unknown as T) : undefined);

  const steps: JSONStep[] = json.steps.map((s) => {
    const advance = s.advanceOn === undefined ? undefined : [s.advanceOn].flat();
    const step: JSONStep = {
      id: s.id,
      ...(s.title !== undefined ? { title: s.title } : {}),
      ...(s.description !== undefined ? { description: s.description } : {}),
      ...(s.target !== undefined ? { target: target(s.target) } : {}),
      ...(s.targetMatch ? { targetMatch: s.targetMatch } : {}),
      ...(s.route !== undefined ? { route: s.route } : {}),
      ...(s.side ? { side: s.side } : {}),
      ...(s.align ? { align: s.align } : {}),
      ...(s.modal !== undefined ? { modal: s.modal } : {}),
      ...(s.interactive !== undefined ? { interactive: s.interactive } : {}),
      ...(s.scroll !== undefined ? { scroll: s.scroll } : {}),
      ...(s.onTargetMissing ? { onTargetMissing: s.onTargetMissing } : {}),
      ...(s.onTargetLost ? { onTargetLost: s.onTargetLost } : {}),
      ...(s.targetTimeout !== undefined ? { targetTimeout: s.targetTimeout } : {}),
      ...(s.enterTimeout !== undefined ? { enterTimeout: s.enterTimeout } : {}),
      ...(s.meta ? { meta: s.meta } : {}),
    };
    if (s.when) step.when = act(s.when);
    if (s.beforeEnter) step.beforeEnter = act(s.beforeEnter);
    if (s.afterLeave) step.afterLeave = act(s.afterLeave);
    if (s.canNext) step.canNext = act(s.canNext);
    if (s.beforeLeave) step.beforeLeave = act(s.beforeLeave);
    if (s.next !== undefined) {
      step.next = typeof s.next === 'object' && s.next !== null ? act(s.next.action) : s.next;
    }
    if (advance) {
      step.advanceOn = advance.map(
        (r): AdvanceOn => ({
          ...(r.event ? { event: r.event } : {}),
          ...(r.target !== undefined ? { target: target(r.target) as TargetInput } : {}),
          ...(r.signal ? { signal: r.signal } : {}),
          ...(r.delay !== undefined ? { delay: r.delay } : {}),
          ...(r.to ? { to: r.to } : {}),
          ...(r.optional ? { optional: true } : {}),
          ...(r.when ? { when: act(r.when) } : {}),
        }),
      );
    }
    return step;
  });

  const goalFrom = (g: NonNullable<TourJSON['goal']>): TourGoal => ({
    ...(g.name ? { name: g.name } : {}),
    ...(g.signal ? { signal: g.signal } : {}),
    ...(g.route ? { route: g.route } : {}),
    ...(g.within !== undefined ? { within: g.within } : {}),
    ...(g.when ? { when: act<NonNullable<TourGoal['when']>>(g.when) } : {}),
    ...(g.event
      ? {
          event: {
            type: g.event.type,
            ...(g.event.target !== undefined
              ? { target: target(g.event.target) as TargetInput }
              : {}),
          },
        }
      : {}),
  });

  let rules: TourRules | undefined;
  if (json.rules) {
    const { audience, trigger: t, schedule, frequency, priority } = json.rules;
    const trigger: NonNullable<TourRules['trigger']> = {};
    if (t?.route) trigger.route = t.route;
    if (t?.signal) trigger.signal = t.signal;
    if (t?.delay !== undefined) trigger.delay = t.delay;
    if (t?.event) {
      trigger.event = { type: t.event.type };
      if (t.event.target !== undefined)
        trigger.event.target = target(t.event.target) as TargetInput;
    }
    if (t?.targetVisible !== undefined)
      trigger.targetVisible = target(t.targetVisible) as TargetInput;
    if (t?.dwell) {
      trigger.dwell = {
        target: target(t.dwell.target) as TargetInput,
        ...(t.dwell.ms !== undefined ? { ms: t.dwell.ms } : {}),
      };
    }
    if (t?.idle !== undefined) trigger.idle = t.idle;
    if (t?.rageClick) {
      const { target: rt, ...rest } = t.rageClick;
      trigger.rageClick = {
        ...rest,
        ...(rt !== undefined ? { target: target(rt) as TargetInput } : {}),
      };
    }
    if (t?.repeat) trigger.repeat = t.repeat;
    rules = {
      ...(schedule ? { schedule } : {}),
      ...(frequency ? { frequency } : {}),
      ...(priority !== undefined ? { priority } : {}),
      ...(audience ? { audience: act<NonNullable<TourRules['audience']>>(audience) } : {}),
      ...(t ? { trigger } : {}),
    };
  }

  return {
    id: json.id,
    steps,
    ...(json.version !== undefined ? { version: json.version } : {}),
    ...(json.modal !== undefined ? { modal: json.modal } : {}),
    ...(json.layer ? { layer: json.layer } : {}),
    ...(json.targetTimeout !== undefined ? { targetTimeout: json.targetTimeout } : {}),
    ...(json.targetMatch ? { targetMatch: json.targetMatch } : {}),
    ...(json.onTargetMissing ? { onTargetMissing: json.onTargetMissing } : {}),
    ...(json.onTargetLost ? { onTargetLost: json.onTargetLost } : {}),
    ...(json.enterTimeout !== undefined ? { enterTimeout: json.enterTimeout } : {}),
    ...(json.data ? { data: json.data } : {}),
    ...(json.goal ? { goal: goalFrom(json.goal) } : {}),
    ...(rules ? { rules } : {}),
    ...overrides,
  };
}
