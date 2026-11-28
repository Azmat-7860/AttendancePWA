import {
  addFractions,
  divFractions,
  formatPaise,
  fraction,
  fractionFromDecimalString,
  fractionFromNumber,
  mulFractions,
  roundHalfUpToPaise,
  subFractions,
  type Fraction,
} from './money';

export type PayType = 'DAILY' | 'HOURLY' | 'MONTHLY';

export type AttendanceStatus = 'PRESENT' | 'ABSENT' | 'HALF_DAY' | 'LEAVE';

export interface PayrollInput {
  payType: PayType;
  dailyWage?: string;
  hourlyRate?: string;
  monthlySalary?: string;
  calendarDaysInMonth?: number;
  standardHours?: number;
  otMultiplier?: number;
  presentDays: number;
  halfDays: number;
  absentDays?: number;
  leaveDays?: number;
  otHours?: number;
  workedMinutes?: number;
  rawOtMinutes?: number;
  otStepMinutes?: number;
  advancesRecovered?: string;
}

export interface PayrollResult {
  hourlyRatePaise: bigint;
  dayPayPaise: bigint;
  halfDayPayPaise: bigint;
  otPayPaise: bigint;
  grossPaise: bigint;
  advancesRecoveredPaise: bigint;
  netPaise: bigint;
  hourlyRate: string;
  dayPay: string;
  halfDayPay: string;
  otHours: number;
  otPay: string;
  gross: string;
  advancesRecovered: string;
  net: string;
}

export interface OvertimeCalculation {
  rawOtMinutes: number;
  roundedOtMinutes: number;
  otHours: number;
}

const DEFAULT_STANDARD_HOURS = 8;
const DEFAULT_OT_MULTIPLIER = 1.5;
const DEFAULT_OT_STEP_MINUTES = 15;
const HALF = fraction(1n, 2n);
const ZERO = fraction(0n, 1n);

/**
 * Rounds raw overtime minutes down to the nearest configurable step (default 15 minutes).
 */
export function roundOtMinutesDown(
  rawOtMinutes: number,
  stepMinutes: number = DEFAULT_OT_STEP_MINUTES
): number {
  if (!Number.isFinite(rawOtMinutes) || rawOtMinutes < 0) {
    throw new RangeError(`rawOtMinutes must be a non-negative finite number, got ${rawOtMinutes}`);
  }
  if (!Number.isInteger(stepMinutes) || stepMinutes <= 0) {
    throw new RangeError(`stepMinutes must be a positive integer, got ${stepMinutes}`);
  }
  return Math.floor(rawOtMinutes / stepMinutes) * stepMinutes;
}

/**
 * Computes raw and step-rounded overtime from total worked minutes on a shift.
 */
export function computeOtFromWorkedMinutes(
  workedMinutes: number,
  standardHours: number = DEFAULT_STANDARD_HOURS,
  stepMinutes: number = DEFAULT_OT_STEP_MINUTES
): OvertimeCalculation {
  if (!Number.isFinite(workedMinutes) || workedMinutes < 0) {
    throw new RangeError(`workedMinutes must be a non-negative finite number, got ${workedMinutes}`);
  }
  if (!Number.isFinite(standardHours) || standardHours <= 0) {
    throw new RangeError(`standardHours must be positive, got ${standardHours}`);
  }
  const standardMinutes = standardHours * 60;
  const rawOtMinutes = Math.max(0, workedMinutes - standardMinutes);
  const roundedOtMinutes = roundOtMinutesDown(rawOtMinutes, stepMinutes);
  return {
    rawOtMinutes,
    roundedOtMinutes,
    otHours: roundedOtMinutes / 60,
  };
}

function resolveOtFraction(input: PayrollInput, standardHours: number): { otFraction: Fraction; otHours: number } {
  const stepMinutes = input.otStepMinutes ?? DEFAULT_OT_STEP_MINUTES;

  if (input.otHours !== undefined) {
    if (!Number.isFinite(input.otHours) || input.otHours < 0) {
      throw new RangeError(`otHours must be a non-negative finite number, got ${input.otHours}`);
    }
    return {
      otFraction: fractionFromNumber(input.otHours),
      otHours: input.otHours,
    };
  }

  if (input.rawOtMinutes !== undefined) {
    const rounded = roundOtMinutesDown(input.rawOtMinutes, stepMinutes);
    return {
      otFraction: fraction(BigInt(rounded), 60n),
      otHours: rounded / 60,
    };
  }

  if (input.workedMinutes !== undefined) {
    const ot = computeOtFromWorkedMinutes(input.workedMinutes, standardHours, stepMinutes);
    return {
      otFraction: fraction(BigInt(ot.roundedOtMinutes), 60n),
      otHours: ot.otHours,
    };
  }

  return { otFraction: ZERO, otHours: 0 };
}

function assertNonNegativeInteger(value: number, field: string): void {
  if (!Number.isInteger(value) || value < 0) {
    throw new RangeError(`${field} must be a non-negative integer, got ${value}`);
  }
}

/**
 * Calculates worker payroll for a period following TRD §12.
 *
 * All intermediate calculations use exact rational BigInt fractions and round
 * HALF_UP to 2 decimal places (integer paise) once at the end of each worker's total.
 */
export function calculatePayroll(input: PayrollInput): PayrollResult {
  const standardHours = input.standardHours ?? DEFAULT_STANDARD_HOURS;
  const otMultiplier = input.otMultiplier ?? DEFAULT_OT_MULTIPLIER;

  if (!Number.isFinite(standardHours) || standardHours <= 0) {
    throw new RangeError(`standardHours must be positive, got ${standardHours}`);
  }
  if (!Number.isFinite(otMultiplier) || otMultiplier < 0) {
    throw new RangeError(`otMultiplier must be non-negative, got ${otMultiplier}`);
  }

  assertNonNegativeInteger(input.presentDays, 'presentDays');
  assertNonNegativeInteger(input.halfDays, 'halfDays');
  if (input.absentDays !== undefined) {
    assertNonNegativeInteger(input.absentDays, 'absentDays');
  }
  if (input.leaveDays !== undefined) {
    assertNonNegativeInteger(input.leaveDays, 'leaveDays');
  }

  const standardHoursFrac = fractionFromNumber(standardHours);
  const otMultiplierFrac = fractionFromNumber(otMultiplier);
  const presentDaysFrac = fraction(BigInt(input.presentDays), 1n);
  const halfDaysFrac = fraction(BigInt(input.halfDays), 1n);

  let dailyRateFrac: Fraction;
  let hourlyRateFrac: Fraction;

  if (input.payType === 'DAILY') {
    if (input.dailyWage === undefined) {
      throw new RangeError('dailyWage is required when payType is DAILY');
    }
    dailyRateFrac = fractionFromDecimalString(input.dailyWage);
    hourlyRateFrac = divFractions(dailyRateFrac, standardHoursFrac);
  } else if (input.payType === 'HOURLY') {
    if (input.hourlyRate === undefined) {
      throw new RangeError('hourlyRate is required when payType is HOURLY');
    }
    hourlyRateFrac = fractionFromDecimalString(input.hourlyRate);
    dailyRateFrac = mulFractions(hourlyRateFrac, standardHoursFrac);
  } else {
    if (input.monthlySalary === undefined) {
      throw new RangeError('monthlySalary is required when payType is MONTHLY');
    }
    if (!input.calendarDaysInMonth || !Number.isInteger(input.calendarDaysInMonth) || input.calendarDaysInMonth <= 0) {
      throw new RangeError('calendarDaysInMonth must be a positive integer when payType is MONTHLY');
    }
    const salaryFrac = fractionFromDecimalString(input.monthlySalary);
    dailyRateFrac = divFractions(salaryFrac, fraction(BigInt(input.calendarDaysInMonth), 1n));
    hourlyRateFrac = divFractions(dailyRateFrac, standardHoursFrac);
  }

  const dayPayFrac = mulFractions(presentDaysFrac, dailyRateFrac);
  const halfDayPayFrac = mulFractions(mulFractions(halfDaysFrac, HALF), dailyRateFrac);

  const { otFraction, otHours } = resolveOtFraction(input, standardHours);
  const otPayFrac = mulFractions(mulFractions(otFraction, hourlyRateFrac), otMultiplierFrac);

  const grossFrac = addFractions(addFractions(dayPayFrac, halfDayPayFrac), otPayFrac);
  const advancesFrac = fractionFromDecimalString(input.advancesRecovered ?? '0.00');
  const netFrac = subFractions(grossFrac, advancesFrac);

  const hourlyRatePaise = roundHalfUpToPaise(hourlyRateFrac);
  const dayPayPaise = roundHalfUpToPaise(dayPayFrac);
  const halfDayPayPaise = roundHalfUpToPaise(halfDayPayFrac);
  const otPayPaise = roundHalfUpToPaise(otPayFrac);
  const grossPaise = roundHalfUpToPaise(grossFrac);
  const advancesRecoveredPaise = roundHalfUpToPaise(advancesFrac);
  const netPaise = roundHalfUpToPaise(netFrac);

  return {
    hourlyRatePaise,
    dayPayPaise,
    halfDayPayPaise,
    otPayPaise,
    grossPaise,
    advancesRecoveredPaise,
    netPaise,
    hourlyRate: formatPaise(hourlyRatePaise),
    dayPay: formatPaise(dayPayPaise),
    halfDayPay: formatPaise(halfDayPayPaise),
    otHours,
    otPay: formatPaise(otPayPaise),
    gross: formatPaise(grossPaise),
    advancesRecovered: formatPaise(advancesRecoveredPaise),
    net: formatPaise(netPaise),
  };
}
