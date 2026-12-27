export interface ApiResponse<T = unknown> {
  success: boolean;
  message: string;
  statusCode: number;
  data: T;
}

export function createSuccessResponse<T>(
  data: T,
  message: string,
  statusCode: number,
): ApiResponse<T> {
  return {
    success: true,
    message,
    statusCode,
    data: (data === undefined || data === null ? {} : data) as T,
  };
}

export function createErrorResponse(
  message: string,
  statusCode: number,
  data: unknown = {},
): ApiResponse {
  return {
    success: false,
    message,
    statusCode,
    data: data ?? {},
  };
}
