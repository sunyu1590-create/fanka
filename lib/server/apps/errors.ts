export class AppDomainError extends Error {
  status: number;
  code?: string;
  details?: Record<string, unknown>;

  constructor(
    status: number,
    message: string,
    meta?: { code?: string; details?: Record<string, unknown> },
  ) {
    super(message);
    this.name = "AppDomainError";
    this.status = status;
    this.code = meta?.code;
    this.details = meta?.details;
  }
}
