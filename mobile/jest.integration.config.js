// Integration tests hit a live ERPNext v16 site. See __tests__/integration/api.integration.test.ts
const base = require('./package.json').jest;

module.exports = {
  ...base,
  testEnvironment: '<rootDir>/jest.integration.env.js',
  setupFilesAfterEnv: ['<rootDir>/jest.integration.setup.js'],
  testMatch: ['**/__tests__/integration/**/*.integration.test.ts'],
  testPathIgnorePatterns: ['/node_modules/'],
};
