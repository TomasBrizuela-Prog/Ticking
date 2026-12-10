import { httpResource, HttpResourceRef } from '@angular/common/http';
import { Injectable } from '@angular/core';

export interface HealthResponse {
  status: string;
  timestamp: string;
}

@Injectable({ providedIn: 'root' })
export class HealthService {
  /** Creates a reactive resource bound to the caller's injection context. */
  createHealthResource(): HttpResourceRef<HealthResponse | undefined> {
    return httpResource<HealthResponse>(() => '/api/health');
  }
}
