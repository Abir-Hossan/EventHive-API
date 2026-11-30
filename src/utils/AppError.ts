export class AppError extends Error {
  readonly status: number;
  readonly errors?: { field: string; message: string }[];

  constructor(
    status: number,
    message: string,
    errors?: { field: string; message: string }[],
  ) {
    super(message);
    this.name = 'AppError';
    this.status = status;
    this.errors = errors;
  }
}
