import { Fixture, loadFixture } from './fixture.ts';

export const SETTLEMENT_ACTIONS = [
  { id: 1, label: 'Send routine correction · quartermaster hour 5, Mara hour 6' },
  { id: 2, label: 'Send fast correction · quartermaster hour 2, Mara hour 3' },
  { id: 3, label: 'Visit quartermaster · ask about grain' },
  { id: 4, label: 'Visit merchant · ask about sales' },
  { id: 5, label: 'Visit Mara · ask what she knows' },
  { id: 6, label: 'Advance fictional time · 1 hour' },
  { id: 7, label: 'Advance fictional time · wait until hour 8' },
  { id: 8, label: 'Explain the release · ask Mara to accept it' },
  { id: 9, label: 'Decline discussion · can return later' },
  { id: 10, label: 'Offer compensation · 1 restitution credit, once' },
] as const;

export class Settlement extends Fixture {
  constructor(instance: WebAssembly.Instance) {
    // Reuse the validated scalar host without selecting or changing a convoy mode.
    const exports = Object.fromEntries(['version', 'init', 'act', 'time', 'enabled', 'len', 'byte']
      .map(name => [`dw_${name}`, instance.exports[`dw_settlement_${name}`]]));
    super({ exports } as WebAssembly.Instance, SETTLEMENT_ACTIONS);
  }
}

export function loadSettlement(url: URL | string): Promise<Settlement> {
  return loadFixture(url, 'convoy.wasm', instance => new Settlement(instance));
}
