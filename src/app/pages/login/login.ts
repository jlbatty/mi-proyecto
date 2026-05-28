import { Component, signal, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Router } from '@angular/router';
import { AuthService } from '../../services/auth.service';
import { environment } from '../../../environments/environment';

@Component({
  selector: 'app-login',
  templateUrl: './login.html',
  styleUrl: './login.scss'
})
export class Login {
  private auth = inject(AuthService);
  private http = inject(HttpClient);
  private router = inject(Router);
  private base = environment.apiUrl;

  currentYear = new Date().getFullYear();
  mode = signal<'login' | 'register'>('login');

  // Login
  usuario = signal('');
  password = signal('');
  showPassword = signal(false);
  loading = signal(false);
  error = signal('');
  success = signal('');

  // Register
  regNombre = signal('');
  regApellido = signal('');
  regUsuario = signal('');
  regPassword = signal('');
  regPasswordConfirm = signal('');
  showRegPassword = signal(false);

  switchToRegister() {
    this.mode.set('register');
    this.error.set('');
    this.success.set('');
  }

  switchToLogin() {
    this.mode.set('login');
    this.error.set('');
    this.success.set('');
  }

  onSubmit() {
    const usuario = this.usuario().trim();
    const pwd = this.password();

    if (!usuario || !pwd) {
      this.error.set('Ingrese usuario y contrasena');
      return;
    }

    this.loading.set(true);
    this.error.set('');

    this.auth.login(usuario, pwd).subscribe({
      next: (res) => {
        this.auth.setSession({ token: res.token, user: res.user });
        this.router.navigate(['/dashboard']);
      },
      error: (err) => {
        this.loading.set(false);
        const msg = err.error?.error || '';
        if (msg.includes('no encontrado')) {
          this.error.set('Usuario no encontrado');
        } else if (msg.includes('incorrecta')) {
          this.error.set('Contrasena incorrecta');
        } else {
          this.error.set('Error al conectar con el servidor');
        }
      }
    });
  }

  onRegister() {
    const nombre = this.regNombre().trim();
    const apellido = this.regApellido().trim();
    const usuario = this.regUsuario().trim();
    const pwd = this.regPassword();
    const pwdConfirm = this.regPasswordConfirm();

    if (!nombre || !usuario || !pwd) {
      this.error.set('Nombre, usuario y contrasena son requeridos');
      return;
    }
    if (pwd.length < 6) {
      this.error.set('La contrasena debe tener al menos 6 caracteres');
      return;
    }
    if (pwd !== pwdConfirm) {
      this.error.set('Las contrasenas no coinciden');
      return;
    }

    this.loading.set(true);
    this.error.set('');

    this.http.post(`${this.base}/auth/register`, {
      nombre,
      apellido,
      usuario,
      contrasena: pwd,
      perfil: 'vendedor'
    }).subscribe({
      next: () => {
        this.loading.set(false);
        this.success.set('Cuenta creada exitosamente. Ahora puede iniciar sesion.');
        this.regNombre.set('');
        this.regApellido.set('');
        this.regUsuario.set('');
        this.regPassword.set('');
        this.regPasswordConfirm.set('');
        setTimeout(() => this.switchToLogin(), 2000);
      },
      error: (err) => {
        this.loading.set(false);
        const msg = err.error?.error || '';
        if (msg.includes('ya existe')) {
          this.error.set('El usuario ya existe');
        } else {
          this.error.set('Error al crear la cuenta');
        }
      }
    });
  }

  togglePassword() {
    this.showPassword.update(v => !v);
  }

  toggleRegPassword() {
    this.showRegPassword.update(v => !v);
  }
}
