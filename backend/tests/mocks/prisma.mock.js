import { jest } from '@jest/globals';
import { mockDeep } from 'jest-mock-extended';
import prisma from '../../src/config/prisma.js';

const mock = mockDeep();

const models = [
  'user',
  'company',
  'companyFinancialBaseline',
  'employee',
  'department',
  'fundingRound',
  'expense',
  'investor',
  'treasuryInvestment',
  'scenario',
  '$queryRaw',
  '$transaction',
];

for (const model of models) {
  Object.defineProperty(prisma, model, {
    get() {
      return mock[model];
    },
    set(val) {
      mock[model] = val;
    },
    configurable: true,
  });
}

mock.$transaction.mockImplementation((fnOrOps) =>
  typeof fnOrOps === 'function' ? fnOrOps(mock) : Promise.all(fnOrOps)
);

export const prismaMock = mock;
