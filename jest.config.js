module.exports = {
  // 限定在 Jest 内转译，根目录 babel.config.js 会干扰 Creator 的 System.register。
  transform: {
    '^.+\\.[jt]s$': ['babel-jest', {
      presets: [
        ['@babel/preset-env', { targets: { node: 'current' } }],
        '@babel/preset-typescript',
      ],
    }],
  },
  testEnvironment: 'node',
  testMatch: ['<rootDir>/tests/**/*.test.js'],
  coverageProvider: 'v8',
  collectCoverageFrom: ['assets/scripts/{core,game,systems}/**/*.ts'],
  coverageThreshold: {
    global: { functions: 80, lines: 80, statements: 80 },
    './assets/scripts/core/': { functions: 80, lines: 80, statements: 80 },
  },
};
