import { describe, expect, it } from 'vitest';
import fixtures from '../../../../shared/fixtures/payroll.json';
import {
  calculatePayroll,
  computeOtFromWorkedMinutes,
  formatPaise,
  parsePaise,
  roundOtMinutesDown,
  type PayType,
  type PayrollInput,
} from './index';

interface FixtureCase {
  id: string;
  description: string;
  inputs: {
    payType: string;
    dailyWage: string;
    standardHours: number;
    otMultiplier: number;
    presentDays: number;
    halfDays: number;
    absentDays?: number;
    leaveDays?: number;
    otHours?: number;
    workedMinutes?: number;
    rawOtMinutes?: number;
    otStepMinutes?: number;
    roundedOtMinutes?: number;
    advancesRecovered: string;
  };
  expected: {
    hourlyRate: string;
    dayPay: string;
    halfDayPay: string;
    otHours: number;
    otPay: string;
    gross: string;
    advancesRecovered: string;
    net: string;
  };
}

describe('payroll fixtures (shared/fixtures/payroll.json)', () => {
  const cases = fixtures.cases as FixtureCase[];

  it('contains CASE-A, CASE-B, and CASE-C', () => {
    expect(cases.map((c) => c.id)).toEqual(['CASE-A', 'CASE-B', 'CASE-C']);
  });

  it.each(cases)('matches expected outputs for $id: $description', (testCase) => {
    const input: PayrollInput = {
      ...testCase.inputs,
      payType: testCase.inputs.payType as PayType,
    };

    const result = calculatePayroll(input);

    expect(result.hourlyRate).toBe(testCase.expected.hourlyRate);
    expect(result.dayPay).toBe(testCase.expected.dayPay);
    expect(result.halfDayPay).toBe(testCase.expected.halfDayPay);
    expect(result.otHours).toBe(testCase.expected.otHours);
    expect(result.otPay).toBe(testCase.expected.otPay);
    expect(result.gross).toBe(testCase.expected.gross);
    expect(result.advancesRecovered).toBe(testCase.expected.advancesRecovered);
    expect(result.net).toBe(testCase.expected.net);

    expect(result.grossPaise).toBe(parsePaise(testCase.expected.gross));
    expect(result.netPaise).toBe(parsePaise(testCase.expected.net));
  });

  it('derives CASE-C overtime from workedMinutes without pre-supplied otHours', () => {
    const caseC = cases.find((c) => c.id === 'CASE-C');
    expect(caseC).toBeDefined();
    if (!caseC) return;

    const result = calculatePayroll({
      payType: caseC.inputs.payType as PayType,
      dailyWage: caseC.inputs.dailyWage,
      standardHours: caseC.inputs.standardHours,
      otMultiplier: caseC.inputs.otMultiplier,
      presentDays: caseC.inputs.presentDays,
      halfDays: caseC.inputs.halfDays,
      workedMinutes: caseC.inputs.workedMinutes,
      otStepMinutes: caseC.inputs.otStepMinutes,
      advancesRecovered: caseC.inputs.advancesRecovered,
    });

    expect(result.otHours).toBe(caseC.expected.otHours);
    expect(result.otPay).toBe(caseC.expected.otPay);
    expect(result.gross).toBe(caseC.expected.gross);
    expect(result.net).toBe(caseC.expected.net);
  });
});

describe('overtime step rounding', () => {
  it('rounds raw overtime minutes down to 15-minute steps by default', () => {
    expect(roundOtMinutesDown(0)).toBe(0);
    expect(roundOtMinutesDown(14)).toBe(0);
    expect(roundOtMinutesDown(15)).toBe(15);
    expect(roundOtMinutesDown(29)).toBe(15);
    expect(roundOtMinutesDown(140)).toBe(135);
  });

  it('supports configurable step sizes', () => {
    expect(roundOtMinutesDown(25, 10)).toBe(20);
    expect(roundOtMinutesDown(55, 30)).toBe(30);
  });

  it('computes overtime from worked minutes and standard shift hours', () => {
    expect(computeOtFromWorkedMinutes(480, 8, 15)).toEqual({
      rawOtMinutes: 0,
      roundedOtMinutes: 0,
      otHours: 0,
    });
    expect(computeOtFromWorkedMinutes(450, 8, 15)).toEqual({
      rawOtMinutes: 0,
      roundedOtMinutes: 0,
      otHours: 0,
    });
    expect(computeOtFromWorkedMinutes(620, 8, 15)).toEqual({
      rawOtMinutes: 140,
      roundedOtMinutes: 135,
      otHours: 2.25,
    });
  });
});

describe('money and HALF_UP rounding', () => {
  it('parses and formats paise without floating point', () => {
    expect(parsePaise('600.00')).toBe(60000n);
    expect(parsePaise('0.05')).toBe(5n);
    expect(parsePaise('-125.50')).toBe(-12550n);
    expect(formatPaise(60000n)).toBe('600.00');
    expect(formatPaise(5n)).toBe('0.05');
    expect(formatPaise(-12550n)).toBe('-125.50');
  });

  it('rounds HALF_UP once at the end of the worker period total', () => {
    // dailyWage = 100.01, halfDays = 1 -> 50.005 -> HALF_UP = 50.01
    // otHours = 1, standardHours = 8, otMultiplier = 1.5 -> 100.01 / 8 * 1.5 = 18.751875
    // exact sum = 50.005 + 18.751875 = 68.756875 -> HALF_UP = 68.76
    const result = calculatePayroll({
      payType: 'DAILY',
      dailyWage: '100.01',
      standardHours: 8,
      otMultiplier: 1.5,
      presentDays: 0,
      halfDays: 1,
      otHours: 1,
      advancesRecovered: '0.00',
    });

    expect(result.halfDayPay).toBe('50.01');
    expect(result.otPay).toBe('18.75');
    expect(result.gross).toBe('68.76');
    expect(result.net).toBe('68.76');
  });

  it('handles negative net when advances exceed gross with HALF_UP rounding', () => {
    const result = calculatePayroll({
      payType: 'DAILY',
      dailyWage: '600.00',
      standardHours: 8,
      otMultiplier: 1.5,
      presentDays: 1,
      halfDays: 0,
      workedMinutes: 620,
      otStepMinutes: 15,
      advancesRecovered: '1000.00',
    });

    // gross = 853.125, advances = 1000 -> net = -146.875 -> HALF_UP = -146.88
    expect(result.gross).toBe('853.13');
    expect(result.net).toBe('-146.88');
  });

  it('supports HOURLY and MONTHLY pay types', () => {
    const hourly = calculatePayroll({
      payType: 'HOURLY',
      hourlyRate: '100.00',
      standardHours: 8,
      otMultiplier: 1.5,
      presentDays: 2,
      halfDays: 0,
      otHours: 2,
      advancesRecovered: '100.00',
    });
    expect(hourly.dayPay).toBe('1600.00');
    expect(hourly.otPay).toBe('300.00');
    expect(hourly.gross).toBe('1900.00');
    expect(hourly.net).toBe('1800.00');

    const monthly = calculatePayroll({
      payType: 'MONTHLY',
      monthlySalary: '15000.00',
      calendarDaysInMonth: 30,
      standardHours: 8,
      otMultiplier: 1.5,
      presentDays: 20,
      halfDays: 1,
      otHours: 0,
      advancesRecovered: '500.00',
    });
    expect(monthly.dayPay).toBe('10000.00');
    expect(monthly.halfDayPay).toBe('250.00');
    expect(monthly.gross).toBe('10250.00');
    expect(monthly.net).toBe('9750.00');
  });
});
