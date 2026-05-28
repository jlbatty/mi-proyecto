import { Component, signal, inject, OnInit } from '@angular/core';
import { ApiService } from '../../services/api.service';
import { AuthService } from '../../services/auth.service';

interface Usuario {
  id: string;
  nombre: string;
  apellido: string;
  usuario: string;
  perfil: string;
  tipoContrato: 'con_basico' | 'sin_basico';
  isActive: boolean;
}

@Component({
  selector: 'app-usuarios',
  templateUrl: './usuarios.html',
  styleUrl: './usuarios.scss'
})
export class Usuarios implements OnInit {
  private api = inject(ApiService);
  private auth = inject(AuthService);

  usuarios = signal<Usuario[]>([]);
  loading = signal(false);

  showConfirmReset = signal(false);
  resettingUser = signal<Usuario | null>(null);

  showAlert = signal(false);
  alertMessage = signal('');
  alertType = signal<'success' | 'error'>('success');

  isAdmin = () => this.auth.user()?.perfil === 'admin';

  ngOnInit() {
    this.loadUsers();
  }

  private loadUsers() {
    this.loading.set(true);
    this.api.getAllUsers().subscribe({
      next: (data) => {
        this.usuarios.set(data);
        this.loading.set(false);
      },
      error: () => this.loading.set(false)
    });
  }

  askResetPassword(user: Usuario) {
    this.resettingUser.set(user);
    this.showConfirmReset.set(true);
  }

  cancelReset() {
    this.showConfirmReset.set(false);
    this.resettingUser.set(null);
  }

  confirmReset() {
    const user = this.resettingUser();
    if (!user) return;
    this.api.resetPassword(user.id).subscribe({
      next: () => {
        this.cancelReset();
        this.alertMessage.set(`Contrasena de ${user.nombre} reseteada a 123456abc`);
        this.alertType.set('success');
        this.showAlert.set(true);
        setTimeout(() => this.showAlert.set(false), 4000);
      },
      error: () => {
        this.cancelReset();
        this.alertMessage.set('Error al resetear contrasena');
        this.alertType.set('error');
        this.showAlert.set(true);
        setTimeout(() => this.showAlert.set(false), 4000);
      }
    });
  }

  onContratoChange(user: Usuario, event: Event) {
    const tipoContrato = (event.target as HTMLSelectElement).value;
    this.api.updateUser(user.id, { tipoContrato }).subscribe({
      next: () => {
        user.tipoContrato = tipoContrato as any;
        this.alertMessage.set(`Contrato de ${user.nombre} actualizado a ${tipoContrato === 'con_basico' ? 'Con basico' : 'Sin basico'}`);
        this.alertType.set('success');
        this.showAlert.set(true);
        setTimeout(() => this.showAlert.set(false), 4000);
      },
      error: () => {
        this.alertMessage.set('Error al actualizar contrato');
        this.alertType.set('error');
        this.showAlert.set(true);
        setTimeout(() => this.showAlert.set(false), 4000);
      }
    });
  }

  getPerfilClass(perfil: string): string {
    return perfil === 'admin' ? 'perfil-admin' : 'perfil-vendedor';
  }

  getContratoClass(tipo: string): string {
    return tipo === 'con_basico' ? 'contrato-basico' : 'contrato-sin';
  }
}
