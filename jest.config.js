module.exports = {
  testEnvironment: 'node',
  testMatch: ['<rootDir>/tests/**/*.test.js'],
  coverageProvider: 'v8',
  collectCoverageFrom: ['assets/scripts/{core,game,systems}/**/*.ts'],
  coverageThreshold: {
    global: { functions: 80, lines: 80, statements: 80 },
    './assets/scripts/core/': { functions: 80, lines: 80, statements: 80 },
  },
};
