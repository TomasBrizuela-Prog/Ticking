import { Routes } from '@angular/router';

export const routes: Routes = [
  // Purchase and ticket screens bring their own frame.
  {
    path: 'events/:id/seats',
    title: 'Elegí tu lugar | Ticking',
    loadComponent: () =>
      import('./features/seat-selection/seat-selection-page').then((m) => m.SeatSelectionPage),
  },
  {
    path: 'checkout/:orderId',
    title: 'Pago | Ticking',
    loadComponent: () => import('./features/checkout/checkout-page').then((m) => m.CheckoutPage),
  },
  {
    path: 'my-tickets/:ticketId',
    title: 'Tu entrada | Ticking',
    loadComponent: () => import('./features/my-tickets/ticket-page').then((m) => m.TicketPage),
  },
  {
    path: '',
    loadComponent: () => import('./core/layout/shell').then((m) => m.Shell),
    children: [
      {
        path: '',
        pathMatch: 'full',
        title: 'Ticking',
        loadComponent: () => import('./features/home/home').then((m) => m.Home),
      },
      {
        path: 'events/:id',
        title: 'Show | Ticking',
        loadComponent: () => import('./features/event/event-detail').then((m) => m.EventDetail),
      },
      {
        path: 'my-tickets',
        title: 'Mis entradas | Ticking',
        loadComponent: () => import('./features/my-tickets/ticket-list').then((m) => m.TicketList),
      },
      {
        path: 'status',
        title: 'Estado del sistema | Ticking',
        loadComponent: () => import('./features/status/status').then((m) => m.Status),
      },
      {
        path: '**',
        title: 'Página no encontrada | Ticking',
        loadComponent: () => import('./features/not-found/not-found').then((m) => m.NotFound),
      },
    ],
  },
];
