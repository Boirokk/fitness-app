export class AppError extends Error {
  status: number;
  code: string;
  extra: Record<string, unknown>;
  constructor(status: number, code: string, message: string, extra: Record<string, unknown> = {}) {
    super(message);
    this.status = status;
    this.code = code;
    this.extra = extra;
  }
}
export const notFound = (what: string) => new AppError(404, 'not_found', `${what} was not found.`);
export const badRequest = (message: string) => new AppError(400, 'invalid', message);
