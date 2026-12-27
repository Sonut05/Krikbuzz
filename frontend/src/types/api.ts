export interface HealthResponse {
  status: 'ok';
}

export interface ApiErrorPayload {
  error: {
    code: string;
    message: string;
    details?: unknown;
    request_id?: string;
  };
}
