// Runs after the preset's setup files: put Node's real fetch back (see jest.integration.env.js).
globalThis.fetch = globalThis.__nodeFetch;
