/** Error with a machine-readable code. */
export class FlowLedgerError extends Error {
  /**
   * @param {string} code  e.g. CYCLE, BAD_AMOUNT, UNKNOWN_NODE
   * @param {string} message
   * @param {{path?: string, cycle?: string[]}} [details]
   */
  constructor(code, message, details = {}) {
    super(message);
    this.name = 'FlowLedgerError';
    this.code = code;
    this.details = details;
    if (details.cycle) this.cycle = details.cycle;
  }
}

/** Plain string order (not locale). */
export const cmp = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
