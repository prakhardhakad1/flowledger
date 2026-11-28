// Three presets. Amounts are micro-credit strings (1 credit = 1,000,000). Prices are per 1M tokens.

const models = {
  premium: { label: 'Premium', inPerM: '3000000', outPerM: '15000000' },
  standard: { label: 'Standard', inPerM: '800000', outPerM: '4000000' },
  mini: { label: 'Mini', inPerM: '150000', outPerM: '600000' },
};

/** @type {{id:string,title:string,blurb:string,policy:object}[]} */
export const PRESETS = [
  {
    id: 'solo',
    title: 'Solo dev with Kiro',
    blurb: 'One person, one conductor, four workers. Coder spills to Verifier, then to Fallback.',
    policy: {
      format: 'agent-meter.policy/1', name: 'Solo dev with Kiro', budget: '32000000', reserveBps: 500, slackTo: 'fallback',
      run: { tasks: 120, load: 100 }, models,
      pools: [
        { id: 'orchestrator', label: 'Orchestrator', kind: 'plan', model: 'standard', bps: 1500, priority: 0, cap: null, spillTo: null },
        { id: 'coder', label: 'Coder', kind: 'code', model: 'premium', bps: 5000, priority: 1, cap: '15000000', spillTo: 'verifier' },
        { id: 'verifier', label: 'Verifier', kind: 'verify', model: 'standard', bps: 1500, priority: 1, cap: '6500000', spillTo: 'fallback' },
        { id: 'reviewer', label: 'Reviewer', kind: 'review', model: 'standard', bps: 1000, priority: 2, cap: null, spillTo: null },
        { id: 'fallback', label: 'Fallback', kind: 'misc', model: 'mini', bps: 1000, priority: 3, cap: null, spillTo: null },
      ],
    },
  },
  {
    id: 'team',
    title: 'Team of 5 agents',
    blurb: 'A bigger run. Premium conductor and coder, capped, with mini as the safety net.',
    policy: {
      format: 'agent-meter.policy/1', name: 'Team of 5 agents', budget: '48000000', reserveBps: 800, slackTo: 'fallback',
      run: { tasks: 200, load: 100 }, models,
      pools: [
        { id: 'orchestrator', label: 'Orchestrator', kind: 'plan', model: 'premium', bps: 1800, priority: 0, cap: '8000000', spillTo: 'reviewer' },
        { id: 'coder', label: 'Coder', kind: 'code', model: 'premium', bps: 4000, priority: 1, cap: '19000000', spillTo: 'fallback' },
        { id: 'verifier', label: 'Verifier', kind: 'verify', model: 'standard', bps: 1800, priority: 1, cap: '8000000', spillTo: 'fallback' },
        { id: 'reviewer', label: 'Reviewer', kind: 'review', model: 'standard', bps: 1400, priority: 2, cap: null, spillTo: null },
        { id: 'fallback', label: 'Fallback', kind: 'misc', model: 'mini', bps: 1000, priority: 3, cap: null, spillTo: null },
      ],
    },
  },
  {
    id: 'crunch',
    title: 'Cost-crunch month',
    blurb: 'Tight budget, big reserve, low caps. Almost every pool ends up downgrading.',
    policy: {
      format: 'agent-meter.policy/1', name: 'Cost-crunch month', budget: '28000000', reserveBps: 1500, slackTo: 'fallback',
      run: { tasks: 120, load: 100 }, models,
      pools: [
        { id: 'orchestrator', label: 'Orchestrator', kind: 'plan', model: 'premium', bps: 1500, priority: 0, cap: '6000000', spillTo: 'reviewer' },
        { id: 'coder', label: 'Coder', kind: 'code', model: 'premium', bps: 4500, priority: 1, cap: '12000000', spillTo: 'verifier' },
        { id: 'verifier', label: 'Verifier', kind: 'verify', model: 'standard', bps: 1500, priority: 1, cap: '5500000', spillTo: 'fallback' },
        { id: 'reviewer', label: 'Reviewer', kind: 'review', model: 'standard', bps: 1500, priority: 2, cap: '3500000', spillTo: 'fallback' },
        { id: 'fallback', label: 'Fallback', kind: 'misc', model: 'mini', bps: 1000, priority: 3, cap: null, spillTo: null },
      ],
    },
  },
];

/** Deep copy so edits never touch the preset. @param {string} id */
export function presetPolicy(id) {
  const p = PRESETS.find((x) => x.id === id) ?? PRESETS[0];
  return JSON.parse(JSON.stringify(p.policy));
}
