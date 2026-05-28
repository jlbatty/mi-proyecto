import { Routes } from '@angular/router';
import { authGuard, loginGuard } from './guards/auth.guard';

export const routes: Routes = [
  {
    path: 'login',
    loadComponent: () => import('./pages/login/login').then(m => m.Login),
    canActivate: [loginGuard]
  },
  {
    path: '',
    redirectTo: 'dashboard',
    pathMatch: 'full'
  },
  {
    path: 'dashboard',
    loadComponent: () => import('./pages/dashboard/dashboard').then(m => m.Dashboard),
    canActivate: [authGuard]
  },
  {
    path: 'ventas',
    loadComponent: () => import('./pages/ventas/ventas').then(m => m.Ventas),
    canActivate: [authGuard]
  },
  {
    path: 'seguimientos',
    loadComponent: () => import('./pages/seguimientos/seguimientos').then(m => m.Seguimientos),
    canActivate: [authGuard]
  },
  {
    path: 'comisiones',
    loadComponent: () => import('./pages/comisiones/comisiones').then(m => m.Comisiones),
    canActivate: [authGuard]
  },
  {
    path: 'usuarios',
    loadComponent: () => import('./pages/usuarios/usuarios').then(m => m.Usuarios),
    canActivate: [authGuard]
  },
  {
    path: '**',
    redirectTo: 'dashboard'
  }
];
