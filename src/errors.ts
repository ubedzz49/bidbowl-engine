export class CommandError extends Error {
  constructor(readonly code: string, message: string) {
    super(message);
  }
}
export function fail(code: string, message: string): never {
  throw new CommandError(code, message);
}
export function ensure(cond: unknown, code: string, message: string): asserts cond {
  if (!cond) fail(code, message);
}
