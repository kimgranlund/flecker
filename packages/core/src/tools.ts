// Internal entry for the repository's own tools (tools/bake-preset.mjs, ADR-0037): the
// compiler, so a script can list a scene's params and their values in Node. Built to
// dist/tools.js as a separate bundle and kept out of package.json `exports`: not public API.
export { compile } from './compile/compile.js';
