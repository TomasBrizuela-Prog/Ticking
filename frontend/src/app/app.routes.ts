import { Routes } from '@angular/router';
import { adminHomeGuard, permissionGuard } from './core/auth/auth.guards';
import { RailItem } from './core/layout/backoffice-shell';
import { queueGuard } from './core/queue/queue-access';

const PRODUCER_RAIL: RailItem[] = [
  { label: 'Resumen', path: '/producer', permission: 'report:read:own', exact: true },
  { label: 'Mis shows', path: '/producer/events', permission: 'event:update:own' },
  { label: 'Órdenes', path: '/producer/orders', permission: 'order:read:own' },
  { label: 'Cobros', path: '/producer/payments', permission: 'payment:connect:own' },
  { label: 'Filas virtuales', path: '/producer/queues', permission: 'performance:manage:own' },
];

const ADMIN_RAIL: RailItem[] = [
  { label: 'Resumen', path: '/admin', permission: 'report:read:all', exact: true },
  { label: 'Portada', path: '/admin/home', permission: 'home:curate' },
  { label: 'Salas', path: '/admin/venues', permission: 'venue:manage' },
  { label: 'Productoras', path: '/admin/organizations', permission: 'user:manage' },
  { label: 'Usuarios y roles', path: '/admin/users', permission: 'user:manage' },
  { label: 'Órdenes', path: '/admin/orders', permission: 'order:refund' },
  { label: 'Filas virtuales', path: '/admin/queues', permission: 'queue:manage' },
  { label: 'Auditoría', path: '/admin/audit', permission: 'audit:read' },
];

const loadBackofficeShell = () =>
  import('./core/layout/backoffice-shell').then((m) => m.BackofficeShell);

const producerRoutes: Routes = [
  {
    path: '',
    pathMatch: 'full',
    title: 'Productor | Ticking',
    canActivate: [permissionGuard('report:read:own')],
    loadComponent: () =>
      import('./features/producer/producer-dashboard').then((m) => m.ProducerDashboard),
  },
  {
    path: 'events',
    title: 'Mis shows | Ticking',
    canActivate: [permissionGuard('event:update:own')],
    loadComponent: () =>
      import('./features/producer/producer-events').then((m) => m.ProducerEvents),
  },
  {
    path: 'events/new',
    title: 'Nuevo show | Ticking',
    canActivate: [permissionGuard('event:create')],
    loadComponent: () =>
      import('./features/producer/event-wizard-page').then((m) => m.EventWizardPage),
  },
  {
    path: 'events/:id/edit',
    title: 'Editar show | Ticking',
    canActivate: [permissionGuard('event:update:own')],
    loadComponent: () =>
      import('./features/producer/event-wizard-page').then((m) => m.EventWizardPage),
  },
  {
    path: 'events/:id/staff',
    title: 'Personal de puerta | Ticking',
    canActivate: [permissionGuard('event:update:own')],
    loadComponent: () =>
      import('./features/producer/event-staff-page').then((m) => m.EventStaffPage),
  },
  {
    path: 'events/:id/manage',
    title: 'Funciones del show | Ticking',
    canActivate: [permissionGuard('performance:manage:own')],
    loadComponent: () =>
      import('./features/producer/event-operations').then((m) => m.EventOperations),
  },
  {
    path: 'queues',
    title: 'Filas virtuales | Ticking',
    canActivate: [permissionGuard('performance:manage:own')],
    loadComponent: () => import('./features/admin/admin-queues').then((m) => m.AdminQueues),
  },
  {
    path: 'payments',
    title: 'Cobros | Ticking',
    canActivate: [permissionGuard('payment:connect:own')],
    loadComponent: () =>
      import('./features/producer/seller-accounts').then((m) => m.SellerAccounts),
  },
  {
    path: 'payments/callback',
    title: 'Conectando Mercado Pago | Ticking',
    canActivate: [permissionGuard('payment:connect:own')],
    loadComponent: () =>
      import('./features/producer/seller-accounts').then((m) => m.SellerAccounts),
  },
  {
    path: 'orders',
    title: 'Órdenes de mis shows | Ticking',
    canActivate: [permissionGuard('order:read:own')],
    loadComponent: () =>
      import('./features/producer/producer-orders').then((m) => m.ProducerOrders),
  },
];

const adminRoutes: Routes = [
  {
    path: '',
    pathMatch: 'full',
    title: 'Administración | Ticking',
    canActivate: [permissionGuard('report:read:all')],
    loadComponent: () => import('./features/admin/admin-dashboard').then((m) => m.AdminDashboard),
  },
  {
    path: 'home',
    title: 'Portada | Ticking',
    canActivate: [permissionGuard('home:curate')],
    loadComponent: () => import('./features/admin/admin-home').then((m) => m.AdminHome),
  },
  {
    path: 'venues',
    title: 'Salas | Ticking',
    canActivate: [permissionGuard('venue:manage')],
    loadComponent: () => import('./features/admin/admin-venues').then((m) => m.AdminVenues),
  },
  {
    path: 'venues/:venueId',
    title: 'Editor de sala | Ticking',
    canActivate: [permissionGuard('venue:manage')],
    loadComponent: () =>
      import('./features/admin/venue-editor-page').then((m) => m.VenueEditorPage),
  },
  {
    path: 'organizations',
    title: 'Productoras | Ticking',
    canActivate: [permissionGuard('user:manage')],
    loadComponent: () =>
      import('./features/admin/admin-organizations').then((m) => m.AdminOrganizations),
  },
  {
    path: 'users',
    title: 'Usuarios y roles | Ticking',
    canActivate: [permissionGuard('user:manage')],
    loadComponent: () => import('./features/admin/admin-users').then((m) => m.AdminUsers),
  },
  {
    path: 'orders',
    title: 'Órdenes | Ticking',
    canActivate: [permissionGuard('order:refund')],
    loadComponent: () => import('./features/admin/admin-orders').then((m) => m.AdminOrders),
  },
  {
    path: 'audit',
    title: 'Auditoría | Ticking',
    canActivate: [permissionGuard('audit:read')],
    loadComponent: () => import('./features/admin/admin-audit').then((m) => m.AdminAudit),
  },
  {
    path: 'queues',
    title: 'Filas virtuales | Ticking',
    canActivate: [permissionGuard('queue:manage')],
    loadComponent: () => import('./features/admin/admin-queues').then((m) => m.AdminQueues),
  },
];

export const routes: Routes = [
  // Purchase, ticket, queue and door screens bring their own frame.
  {
    path: 'events/:id/seats',
    title: 'Elegí tu lugar | Ticking',
    // Buying needs an account: the server holds the seats in the buyer's name.
    canActivate: [permissionGuard(), queueGuard],
    loadComponent: () =>
      import('./features/seat-selection/seat-selection-page').then((m) => m.SeatSelectionPage),
  },
  {
    path: 'queue/:id',
    title: 'Fila virtual | Ticking',
    canActivate: [permissionGuard()],
    loadComponent: () => import('./features/queue/queue-page').then((m) => m.QueuePage),
  },
  {
    path: 'checkout/:orderId',
    title: 'Pago | Ticking',
    canActivate: [permissionGuard()],
    loadComponent: () => import('./features/checkout/checkout-page').then((m) => m.CheckoutPage),
  },
  {
    path: 'my-tickets/:ticketId',
    title: 'Tu entrada | Ticking',
    canActivate: [permissionGuard()],
    loadComponent: () => import('./features/my-tickets/ticket-page').then((m) => m.TicketPage),
  },
  {
    path: 'staff',
    title: 'Control de puerta | Ticking',
    canActivate: [permissionGuard('ticket:validate')],
    loadComponent: () => import('./features/staff/door-page').then((m) => m.DoorPage),
  },
  {
    path: 'producer',
    canActivate: [permissionGuard()],
    data: { areaTitle: 'Productor', rail: PRODUCER_RAIL },
    loadComponent: loadBackofficeShell,
    children: producerRoutes,
  },
  {
    path: 'admin',
    canActivate: [permissionGuard()],
    data: { areaTitle: 'Administración', rail: ADMIN_RAIL },
    loadComponent: loadBackofficeShell,
    children: adminRoutes,
  },
  {
    path: '',
    loadComponent: () => import('./core/layout/shell').then((m) => m.Shell),
    children: [
      {
        path: '',
        pathMatch: 'full',
        title: 'Ticking',
        canActivate: [adminHomeGuard],
        loadComponent: () => import('./features/home/home').then((m) => m.Home),
      },
      {
        path: 'events/:id',
        title: 'Show | Ticking',
        loadComponent: () => import('./features/event/event-detail').then((m) => m.EventDetail),
      },
      {
        path: 'search',
        title: 'Buscar | Ticking',
        loadComponent: () => import('./features/search/search-page').then((m) => m.SearchPage),
      },
      {
        path: 'categories/:category',
        title: 'Categoría | Ticking',
        loadComponent: () => import('./features/search/search-page').then((m) => m.SearchPage),
      },
      {
        path: 'my-tickets',
        title: 'Mis entradas | Ticking',
        canActivate: [permissionGuard()],
        loadComponent: () => import('./features/my-tickets/ticket-list').then((m) => m.TicketList),
      },
      {
        path: 'account',
        title: 'Mi cuenta | Ticking',
        canActivate: [permissionGuard('account:manage:own')],
        loadComponent: () => import('./features/account/account-page').then((m) => m.AccountPage),
      },
      {
        path: 'account/orders/:orderId',
        title: 'Detalle de la compra | Ticking',
        canActivate: [permissionGuard('account:manage:own')],
        loadComponent: () =>
          import('./features/account/order-detail-page').then((m) => m.OrderDetailPage),
      },
      {
        path: 'login',
        title: 'Ingresar | Ticking',
        loadComponent: () => import('./features/auth/login-page').then((m) => m.LoginPage),
      },
      {
        path: 'register',
        title: 'Crear cuenta | Ticking',
        loadComponent: () => import('./features/auth/register-page').then((m) => m.RegisterPage),
      },
      {
        path: 'forgot-password',
        title: 'Recuperar contraseña | Ticking',
        loadComponent: () =>
          import('./features/auth/forgot-password-page').then((m) => m.ForgotPasswordPage),
      },
      {
        path: 'reset-password',
        title: 'Nueva contraseña | Ticking',
        loadComponent: () =>
          import('./features/auth/reset-password-page').then((m) => m.ResetPasswordPage),
      },
      {
        path: 'verify-email',
        title: 'Verificar email | Ticking',
        loadComponent: () =>
          import('./features/auth/verify-email-page').then((m) => m.VerifyEmailPage),
      },
      {
        path: 'auth/callback',
        title: 'Ingresando | Ticking',
        loadComponent: () =>
          import('./features/auth/auth-callback-page').then((m) => m.AuthCallbackPage),
      },
      {
        path: '403',
        title: 'Sin permiso | Ticking',
        loadComponent: () => import('./features/forbidden/forbidden').then((m) => m.Forbidden),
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
