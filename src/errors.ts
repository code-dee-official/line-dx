import type { FlexValidationIssue } from './flex/validator';

/** Base error for everything thrown by line-dx. */
export class LineDxError extends Error {
  readonly code: string;

  constructor(code: string, message: string) {
    super(message);
    this.name = 'LineDxError';
    this.code = code;
  }
}

/** Thrown when a Flex payload fails `validateFlexPayload()`. */
export class FlexValidationError extends LineDxError {
  readonly errors: FlexValidationIssue[];

  constructor(errors: FlexValidationIssue[]) {
    const summary = errors.map((e) => `  - ${e.path}: ${e.message}`).join('\n');
    super('FLEX_VALIDATION_FAILED', `Invalid Flex payload (${errors.length} error${errors.length === 1 ? '' : 's'}):\n${summary}`);
    this.name = 'FlexValidationError';
    this.errors = errors;
  }
}
