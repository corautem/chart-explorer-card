// The two Node pieces lang.test.ts uses; the project has no @types/node.
declare module 'node:fs' {
  export function readdirSync(path: URL): string[];
  export function readFileSync(path: URL, encoding: 'utf8'): string;
  export function writeFileSync(path: URL, data: string): void;
}
declare const process: { env: Record<string, string | undefined> };
