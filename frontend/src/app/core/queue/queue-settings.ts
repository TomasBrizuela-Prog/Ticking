// Invented figures: the virtual queue is still simulated.
import { QueueSetting } from '../backoffice/backoffice.models';

export const QUEUE_SETTINGS: QueueSetting[] = [
  {
    performanceId: 'the-weeknd-0305',
    eventName: 'The Weeknd: After Hours Til Dawn',
    when: 'Vie 5 mar, 22 h',
    enabled: true,
    admittedPerMinute: 400,
  },
  {
    performanceId: 'argentina-brasil-0325',
    eventName: 'Argentina vs. Brasil',
    when: 'Jue 25 mar, 21 h',
    enabled: true,
    admittedPerMinute: 600,
  },
  {
    performanceId: 'bad-bunny-0313',
    eventName: 'Bad Bunny: World Tour',
    when: 'Sáb 13 mar, 21 h',
    enabled: false,
    admittedPerMinute: 300,
  },
];
