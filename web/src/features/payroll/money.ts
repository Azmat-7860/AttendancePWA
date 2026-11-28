/**
 * Exact fixed-point and rational arithmetic helpers for currency calculations.
 *
 * Uses BigInt exclusively so currency math never touches IEEE-754 floating point.
 * 1 INR = 100 paise.
 */

const DECIMAL_PATTERN = /^(-?)(\d+)(?:\.(\d+))?$/;

export interface Fraction {
  readonly num: bigint;
  readonly den: bigint;
}

function absBigInt(value: bigint): bigint {
  return value < 0n ? -value : value;
}

function gcd(a: bigint, b: bigint): bigint {
  let x = absBigInt(a);
  let y = absBigInt(b);
  while (y !== 0n) {
    const t = x % y;
    x = y;
    y = t;
  }
  return x === 0n ? 1n : x;
}

export function fraction(num: bigint, den = 1n): Fraction {
  if (den === 0n) {
    throw new RangeError('Division by zero in Fraction');
  }
  const sign = den < 0n ? -1n : 1n;
  const signedNum = num * sign;
  const positiveDen = absBigInt(den);
  const divisor = gcd(signedNum, positiveDen);
  return {
    num: signedNum / divisor,
    den: positiveDen / divisor,
  };
}

export function fractionFromDecimalString(value: string): Fraction {
  const trimmed = value.trim();
  const match = DECIMAL_PATTERN.exec(trimmed);
  if (!match) {
    throw new RangeError(`Invalid decimal value: "${value}"`);
  }
  const [, signStr, intPart, fracPart = ''] = match;
  const digits = `${intPart}${fracPart}`;
  const den = 10n ** BigInt(fracPart.length);
  const absNum = BigInt(digits);
  const num = signStr === '-' ? -absNum : absNum;
  return fraction(num, den);
}

export function fractionFromNumber(value: number): Fraction {
  if (!Number.isFinite(value)) {
    throw new RangeError(`Non-finite number cannot be converted to Fraction: ${value}`);
  }
  // Handle standard decimal numbers (and scientific notation if ever passed) cleanly
  const str = value.toString();
  if (!str.includes('e') && !str.includes('E')) {
    return fractionFromDecimalString(str);
  }
  // Fallback for scientific notation: expand via fixed precision string
  const fixed = value.toFixed(10).replace(/\.?0+$/, '');
  return fractionFromDecimalString(fixed);
}

export function addFractions(a: Fraction, b: Fraction): Fraction {
  return fraction(a.num * b.den + b.num * a.den, a.den * b.den);
}

export function subFractions(a: Fraction, b: Fraction): Fraction {
  return fraction(a.num * b.den - b.num * a.den, a.den * b.den);
}

export function mulFractions(a: Fraction, b: Fraction): Fraction {
  return fraction(a.num * b.num, a.den * b.den);
}

export function divFractions(a: Fraction, b: Fraction): Fraction {
  if (b.num === 0n) {
    throw new RangeError('Division by zero in divFractions');
  }
  return fraction(a.num * b.den, a.den * b.num);
}

/**
 * Rounds an exact rupee Fraction to integer paise using HALF_UP
 * (matches java.math.BigDecimal RoundingMode.HALF_UP to 2 decimal places).
 */
export function roundHalfUpToPaise(rupees: Fraction): bigint {
  const paiseNumerator = rupees.num * 100n;
  const den = rupees.den;
  const isNegative = paiseNumerator < 0n;
  const absNum = isNegative ? -paiseNumerator : paiseNumerator;
  const quotient = absNum / den;
  const remainder = absNum % den;
  const roundedAbs = remainder * 2n >= den ? quotient + 1n : quotient;
  return isNegative && roundedAbs !== 0n ? -roundedAbs : roundedAbs;
}

/**
 * Parses a decimal rupee string (e.g. "600.00") into exact integer paise.
 */
export function parsePaise(amount: string): bigint {
  const frac = fractionFromDecimalString(amount);
  const scaled = frac.num * 100n;
  if (scaled % frac.den !== 0n) {
    throw new RangeError(`Amount "${amount}" has more than 2 decimal places`);
  }
  return scaled / frac.den;
}

/**
 * Formats integer paise as a 2-decimal string (e.g. 60000n -> "600.00").
 */
export function formatPaise(paise: bigint): string {
  const isNegative = paise < 0n;
  const absPaise = isNegative ? -paise : paise;
  const rupees = absPaise / 100n;
  const cents = absPaise % 100n;
  const formatted = `${rupees.toString()}.${cents.toString().padStart(2, '0')}`;
  return isNegative ? `-${formatted}` : formatted;
}
