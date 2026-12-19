import { Component } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { RateLimitNotice } from './shared/rate-limit-notice/rate-limit-notice';

@Component({
  imports: [RateLimitNotice, RouterOutlet],
  selector: 'app-root',
  template: '<router-outlet /><app-rate-limit-notice />',
})
export class App {}
