// Three starting plans. Rates and amounts are examples, not tax advice.
const R = (n) => String(BigInt(n) * 100n); // rupees -> paise string

/** @typedef {{id:string,title:string,blurb:string,payout:string,plan:import('./plan.js').Plan}} Preset */

/** @type {Preset[]} */
export const PRESETS = [
  {
    id: 'designer',
    title: 'Solo designer',
    blurb: 'No GST. Rent, EMI, a capped emergency fund that overflows into a SIP.',
    payout: R(150000),
    plan: {
      version: 1, name: 'Solo designer', gst: { enabled: false, rateBps: 1800 },
      rules: [
        { id: 'r-tax', label: 'Income-tax reserve', kind: 'tax', mode: 'percent', bps: 1200, step: 1 },
        { id: 'r-rent', label: 'Rent', kind: 'bills', mode: 'fixed', amount: R(18000), step: 2 },
        { id: 'r-internet', label: 'Internet & phone', kind: 'bills', mode: 'fixed', amount: R(1500), step: 2 },
        { id: 'r-emi', label: 'Laptop EMI', kind: 'bills', mode: 'fixed', amount: R(6500), step: 2 },
        { id: 'r-emergency', label: 'Emergency fund', kind: 'savings', mode: 'percent', bps: 2500, step: 3, target: R(300000), saved: R(285000), spillTo: 'r-sip' },
        { id: 'r-sip', label: 'SIP: index fund', kind: 'invest', mode: 'percent', bps: 4000, step: 4 },
        { id: 'r-fun', label: 'Guilt-free spending', kind: 'spend', mode: 'remainder', step: 4 },
      ],
    },
  },
  {
    id: 'gst-dev',
    title: 'GST-registered dev',
    blurb: 'Payment includes 18% GST. GST is set aside first, then tax, bills, savings.',
    payout: R(236000),
    plan: {
      version: 1, name: 'GST-registered dev', gst: { enabled: true, rateBps: 1800 },
      rules: [
        { id: 'r-tax', label: 'Advance tax (TDS gap)', kind: 'tax', mode: 'percent', bps: 2000, step: 1 },
        { id: 'r-rent', label: 'Rent', kind: 'bills', mode: 'fixed', amount: R(25000), step: 2 },
        { id: 'r-internet', label: 'Internet & phone', kind: 'bills', mode: 'fixed', amount: R(2000), step: 2 },
        { id: 'r-emi', label: 'Bike EMI', kind: 'bills', mode: 'fixed', amount: R(15000), step: 2 },
        { id: 'r-tools', label: 'SaaS & tools', kind: 'bills', mode: 'fixed', amount: R(5000), step: 2 },
        { id: 'r-emergency', label: 'Emergency fund', kind: 'savings', mode: 'percent', bps: 2000, step: 3, target: R(600000), saved: R(585000), spillTo: 'r-sip' },
        { id: 'r-sip', label: 'SIP + PPF', kind: 'invest', mode: 'percent', bps: 3500, step: 4 },
        { id: 'r-fun', label: 'Guilt-free spending', kind: 'spend', mode: 'remainder', step: 4 },
      ],
    },
  },
  {
    id: 'startup',
    title: 'Early-stage startup',
    blurb: 'Customer receipts with GST. Payroll first, runway reserve, then a profit split.',
    payout: R(1200000),
    plan: {
      version: 1, name: 'Early-stage startup', gst: { enabled: true, rateBps: 1800 },
      rules: [
        { id: 'r-tax', label: 'Corporate tax reserve', kind: 'tax', mode: 'percent', bps: 2000, step: 1 },
        { id: 'r-payroll', label: 'Payroll', kind: 'bills', mode: 'fixed', amount: R(450000), step: 2 },
        { id: 'r-cloud', label: 'Cloud & tools', kind: 'bills', mode: 'fixed', amount: R(60000), step: 2 },
        { id: 'r-office', label: 'Office rent', kind: 'bills', mode: 'fixed', amount: R(50000), step: 2 },
        { id: 'r-runway', label: 'Runway reserve', kind: 'savings', mode: 'percent', bps: 3000, step: 3, target: R(1000000), saved: R(950000), spillTo: 'r-growth' },
        { id: 'r-growth', label: 'Growth budget', kind: 'invest', mode: 'percent', bps: 3000, step: 4 },
        { id: 'r-founders', label: "Founders' draw", kind: 'profit', mode: 'remainder', step: 4 },
        { id: 'r-retained', label: 'Retained profit', kind: 'profit', mode: 'remainder', step: 4 },
      ],
    },
  },
];

export const DEFAULT_PRESET = PRESETS[0];
