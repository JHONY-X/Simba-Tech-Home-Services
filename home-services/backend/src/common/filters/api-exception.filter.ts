import { ArgumentsHost, Catch, ExceptionFilter, HttpException, HttpStatus } from '@nestjs/common';
import type { Request, Response } from 'express';

@Catch()
export class ApiExceptionFilter implements ExceptionFilter {
  catch(exception: unknown, host: ArgumentsHost): void {
    const http = host.switchToHttp();
    const response = http.getResponse<Response>();
    const request = http.getRequest<Request>();
    const statusCode = exception instanceof HttpException ? exception.getStatus() : HttpStatus.INTERNAL_SERVER_ERROR;
    const raw = exception instanceof HttpException ? exception.getResponse() : 'Internal server error';
    const rawMessage = typeof raw === 'object' && raw !== null ? (raw as { message?: unknown }).message : undefined;
    const message = typeof raw === 'string' ? raw : Array.isArray(rawMessage) ? 'Validation failed' : typeof rawMessage === 'string' ? rawMessage : 'Request failed';
    const details = typeof raw === 'object' && raw !== null ? (raw as { message?: unknown }).message : undefined;
    response.status(statusCode).json({ statusCode, code: statusCode >= 500 ? 'INTERNAL_ERROR' : `HTTP_${statusCode}`, message, details: details ?? null, path: request.originalUrl, timestamp: new Date().toISOString() });
  }
}
