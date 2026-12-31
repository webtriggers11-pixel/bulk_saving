import { COMMISSION_STEP_BPS, MAX_COMMISSION_BPS } from '@bulk/shared';
import { registerDecorator, type ValidationOptions } from 'class-validator';

/**
 * A commission in basis points (FEAT-056, ADR-0066): an integer, 0 to 50%, in steps of 0.5%. One
 * rule rather than four stacked ones, so a bad value is explained once.
 */
export function IsCommissionBps(options?: ValidationOptions) {
  return (object: object, propertyName: string) =>
    registerDecorator({
      name: 'isCommissionBps',
      target: object.constructor,
      propertyName,
      options: {
        message: `commission must be 0% to ${MAX_COMMISSION_BPS / 100}%, in steps of ${COMMISSION_STEP_BPS / 100}%.`,
        ...options,
      },
      validator: {
        validate: (value: unknown) =>
          typeof value === 'number' &&
          Number.isInteger(value) &&
          value >= 0 &&
          value <= MAX_COMMISSION_BPS &&
          value % COMMISSION_STEP_BPS === 0,
      },
    });
}
