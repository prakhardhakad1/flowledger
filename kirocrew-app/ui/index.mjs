// Kiro Crew federated entry. Pattern copied from the shipped demo app (host modules, no JSX, no build step).
// It embeds the standalone page. NOT run inside Kiro Crew by the author: see README "What was tested".
const React = window.__kirocrew_modules.react
const { createElement: h } = React

export default function BudgetGuard() {
  return h('iframe', {
    src: '/apps/budget-guard/ui/guard.html',
    title: 'FlowLedger Budget Guard',
    style: { width: '100%', height: 'calc(100vh - 64px)', border: '0' },
  })
}
