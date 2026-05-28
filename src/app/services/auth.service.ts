import { Injectable, inject, signal, computed } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Router } from '@angular/router';
import { environment } from '../../environments/environment';

export interface AuthUser {
  id: string;
  nombre: string;
  apellido: string;
  usuario: string;
  perfil: string;
  tipoContrato: 'con_basico' | 'sin_basico';
}

@Injectable({ providedIn: 'root' })
export class AuthService {
  private http = inject(HttpClient);
  private router = inject(Router);
  private base = environment.apiUrl;

  private currentUser = signal<AuthUser | null>(this.loadUser());
  private token = signal<string | null>(this.loadToken());

  user = this.currentUser.asReadonly();
  isLoggedIn = computed(() => !!this.token());

  login(usuario: string, contraseña: string) {
    return this.http.post<any>(`${this.base}/auth/login`, { usuario, contrasena: contraseña });
  }

  setSession(data: { token: string; user: AuthUser }) {
    this.token.set(data.token);
    this.currentUser.set(data.user);
    localStorage.setItem('auth_token', data.token);
    localStorage.setItem('auth_user', JSON.stringify(data.user));
  }

  logout() {
    this.token.set(null);
    this.currentUser.set(null);
    localStorage.removeItem('auth_token');
    localStorage.removeItem('auth_user');
    this.router.navigate(['/login']);
  }

  getToken(): string | null {
    return this.token();
  }

  private loadToken(): string | null {
    return localStorage.getItem('auth_token');
  }

  private loadUser(): AuthUser | null {
    const raw = localStorage.getItem('auth_user');
    if (!raw) return null;
    try { return JSON.parse(raw); } catch { return null; }
  }
}
