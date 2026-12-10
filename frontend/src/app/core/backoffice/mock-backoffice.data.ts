import { QueueSetting } from './backoffice.models';

// Invented figures, only to give the back office something to show.

/** Colors of the poster generated for a show without a flyer. Content, like every poster. */
export const GENERATED_POSTER_PALETTE = { bg: '#1B1F5E', fg: '#F7F8FA', accent: '#7FDCEB' };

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
