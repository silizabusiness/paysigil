import { readFile } from "node:fs/promises";
const orig = globalThis.fetch;
globalThis.fetch = async (input, init) => {
  const url = typeof input === "string" ? input : input?.url ?? String(input);
  if (url.startsWith("file:")) {
    const b = await readFile(new URL(url));
    return new Response(b, { headers: { "content-type": "application/wasm" } });
  }
  return orig(input, init);
};
