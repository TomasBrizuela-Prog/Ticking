import { Routes } from '@angular/router';

export const routes: Routes = [
  {
    path: '',
    title: 'Ticking',
    loadComponent: () => import('./features/home/home').then((m) => m.Home),
  },
  { path: '**', redirectTo: '' },
];
