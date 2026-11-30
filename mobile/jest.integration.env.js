// Node test environment that keeps Node's real fetch: the jest-expo preset swaps the global
// fetch for expo/fetch (native module, unusable in Node). Integration tests restore it in setup.
const NodeEnvironment = require('jest-environment-node').TestEnvironment;

module.exports = class IntegrationEnvironment extends NodeEnvironment {
  constructor(config, context) {
    super(config, context);
    this.global.__nodeFetch = this.global.fetch;
  }
};
