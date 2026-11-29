// Single source of truth for navigation. All hrefs are relative to the repo root;
// nav.js resolves them against the site base, so pages at any depth work.
// Later items (apps v2) may flip `ready` to true for pages they add. Nothing else here.
export const SITE = {
  name: 'FlowLedger',
  repo: 'https://github.com/prakhardhakad1/flowledger',
  links: [
    { href: 'how-it-works.html', label: 'How it works' },
    { href: 'proof.html', label: 'Proof' },
    { href: 'playground.html', label: 'Playground' },
    { href: 'docs.html', label: 'Docs' },
  ],
  apps: [
    { id: 'fin-cascade', label: 'Fin Cascade', blurb: 'Split a payout into tax, rent and savings', href: 'apps/fin-cascade/',
      pages: [
        { href: 'apps/fin-cascade/', label: 'Dashboard', ready: true },
        { href: 'apps/fin-cascade/planner.html', label: 'Planner', ready: false },
        { href: 'apps/fin-cascade/simulator.html', label: 'Simulator', ready: false },
        { href: 'apps/fin-cascade/reports.html', label: 'Reports', ready: false },
        { href: 'apps/fin-cascade/settings.html', label: 'Settings', ready: false },
      ] },
    { id: 'agent-meter', label: 'Agent Meter', blurb: 'A credit governor for AI agents', href: 'apps/agent-meter/',
      pages: [
        { href: 'apps/agent-meter/', label: 'Mission Control', ready: true },
        { href: 'apps/agent-meter/policy.html', label: 'Policy Studio', ready: false },
        { href: 'apps/agent-meter/runs.html', label: 'Runs', ready: false },
        { href: 'apps/agent-meter/reports.html', label: 'Reports', ready: false },
        { href: 'apps/agent-meter/settings.html', label: 'Settings', ready: false },
      ] },
    { id: 'budget-guard', label: 'Budget Guard', blurb: 'The core inside a Kiro Crew app', href: 'kirocrew-app/ui/guard.html', pages: [] },
  ],
  footer: [
    { href: 'built-with-kiro.html', label: 'Built with Kiro' },
    { href: 'changelog.html', label: 'Changelog' },
    { href: 'docs.html', label: 'Docs' },
    { href: 'proof.html', label: 'Proof' },
  ],
};
