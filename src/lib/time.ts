let nowImpl = () => Date.now();
let sleepImpl = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

export function now(): number {
  return nowImpl();
}

export function sleep(ms: number): Promise<void> {
  return sleepImpl(ms);
}

export function setTimeForTests(next?: { now?: () => number; sleep?: (ms: number) => Promise<void> }): void {
  nowImpl = next?.now ?? (() => Date.now());
  sleepImpl = next?.sleep ?? ((ms: number) => new Promise((resolve) => setTimeout(resolve, ms)));
}
