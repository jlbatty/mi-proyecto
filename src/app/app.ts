import { Component, signal, inject, computed, HostListener } from '@angular/core';
import { RouterOutlet, RouterLink, RouterLinkActive, Router, NavigationEnd } from '@angular/router';
import { HttpClient } from '@angular/common/http';
import { AuthService } from './services/auth.service';
import { environment } from '../environments/environment';
import { filter } from 'rxjs/operators';

@Component({
  selector: 'app-root',
  imports: [RouterOutlet, RouterLink, RouterLinkActive],
  templateUrl: './app.html',
  styleUrl: './app.scss'
})
export class App {
  private auth = inject(AuthService);
  private http = inject(HttpClient);
  private router = inject(Router);

  protected readonly title = signal('previtalVentas');
  protected sidebarCollapsed = signal(false);
  protected mobileMenuOpen = signal(false);
  protected isMobile = signal(window.innerWidth < 768);

  @HostListener('window:resize')
  onResize() {
    const mobile = window.innerWidth < 768;
    this.isMobile.set(mobile);
    if (!mobile) {
      this.mobileMenuOpen.set(false);
    }
  }

  constructor() {
    this.router.events.pipe(
      filter(e => e instanceof NavigationEnd)
    ).subscribe(() => {
      this.mobileMenuOpen.set(false);
    });
  }

  protected isLoggedIn = this.auth.isLoggedIn;
  protected user = this.auth.user;

  protected userInitials = computed(() => {
    const u = this.user();
    if (!u) return 'PV';
    const n = u.nombre?.[0] || '';
    const a = u.apellido?.[0] || '';
    return (n + a).toUpperCase() || 'BV';
  });

  protected today = new Date().toLocaleDateString('es-ES', {
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric'
  });

  protected navItems = computed(() => {
    const items = [
      { path: '/dashboard', label: 'Dashboard', icon: 'dashboard' },
      { path: '/ventas', label: 'Ventas', icon: 'ventas' },
      { path: '/seguimientos', label: 'Seguimientos', icon: 'seguimientos' },
      { path: '/comisiones', label: 'Comisiones', icon: 'comisiones' },
    ];
    if (this.user()?.perfil === 'admin') {
      items.push({ path: '/usuarios', label: 'Usuarios', icon: 'usuarios' });
    }
    return items;
  });

  // User menu
  showUserMenu = signal(false);
  showChangePassword = signal(false);
  pwdCurrent = signal('');
  pwdNew = signal('');
  pwdConfirm = signal('');
  pwdError = signal('');
  pwdSuccess = signal('');
  pwdLoading = signal(false);
  showPwdNew = signal(false);
  showPwdConfirm = signal(false);

  togglePwdNew() { this.showPwdNew.update(v => !v); }
  togglePwdConfirm() { this.showPwdConfirm.update(v => !v); }

  toggleUserMenu() {
    this.showUserMenu.update(v => !v);
  }

  closeUserMenu() {
    this.showUserMenu.set(false);
  }

  openChangePassword() {
    this.showUserMenu.set(false);
    this.pwdCurrent.set('');
    this.pwdNew.set('');
    this.pwdConfirm.set('');
    this.pwdError.set('');
    this.pwdSuccess.set('');
    this.showPwdNew.set(false);
    this.showPwdConfirm.set(false);
    this.showChangePassword.set(true);
  }

  closeChangePassword() {
    this.showChangePassword.set(false);
  }

  submitChangePassword() {
    const current = this.pwdCurrent();
    const newPwd = this.pwdNew();
    const confirm = this.pwdConfirm();

    if (!current || !newPwd || !confirm) {
      this.pwdError.set('Todos los campos son requeridos');
      return;
    }
    if (newPwd.length < 6) {
      this.pwdError.set('La nueva contrasena debe tener al menos 6 caracteres');
      return;
    }
    if (newPwd !== confirm) {
      this.pwdError.set('Las contrasenas no coinciden');
      return;
    }

    this.pwdLoading.set(true);
    this.pwdError.set('');

    const userId = this.user()?.id;
    this.http.post(`${environment.apiUrl}/auth/change-password`, {
      userId,
      currentPassword: current,
      newPassword: newPwd
    }).subscribe({
      next: () => {
        this.pwdLoading.set(false);
        this.pwdSuccess.set('Contrasena actualizada correctamente');
        setTimeout(() => this.closeChangePassword(), 2000);
      },
      error: (err) => {
        this.pwdLoading.set(false);
        const msg = err.error?.error || '';
        if (msg.includes('incorrecta')) {
          this.pwdError.set('La contrasena actual es incorrecta');
        } else {
          this.pwdError.set('Error al cambiar la contrasena');
        }
      }
    });
  }

  toggleSidebar() {
    if (this.isMobile()) {
      this.mobileMenuOpen.update(v => !v);
    } else {
      this.sidebarCollapsed.update(v => !v);
    }
  }

  toggleMobileMenu() {
    this.mobileMenuOpen.update(v => !v);
  }

  closeMobileMenu() {
    this.mobileMenuOpen.set(false);
  }

  logout() {
    this.auth.logout();
  }
}
