import { Component, signal, computed, inject, OnInit } from '@angular/core';
import { ApiService } from '../../services/api.service';

interface Seguimiento {
  id: string;
  nombreCompleto: string;
  cedula: string;
  celular: string;
  correo: string;
  paquete: string;
  categoria: string;
  monto: number;
  duracionMeses: number;
  fechaVenta: string;
  fechaFinTratamiento: string;
  fechaSeguimiento: string;
  diasTranscurridos: number;
  diasRestantes: number;
  porcentajeProgreso: number;
  estadoSeguimiento: 'por_contactar' | 'en_tratamiento' | 'seguimiento_pendiente' | 'finalizado';
  notas: string;
}

@Component({
  selector: 'app-seguimientos',
  templateUrl: './seguimientos.html',
  styleUrl: './seguimientos.scss'
})
export class Seguimientos implements OnInit {
  private api = inject(ApiService);

  searchTerm = signal('');
  selectedEstado = signal('todos');
  today = new Date();

  seguimientos = signal<Seguimiento[]>([]);

  // Notas modal
  showNotasModal = signal(false);
  selectedSeguimiento = signal<Seguimiento | null>(null);
  notasTexto = signal('');

  // Edit contact
  editingContactId = signal<string | null>(null);
  editCelular = signal('');
  editCorreo = signal('');

  // Confirm dialogs
  showConfirmFinalizar = signal(false);
  finalizandoSeg = signal<Seguimiento | null>(null);
  showConfirmContactado = signal(false);
  contactandoSeg = signal<Seguimiento | null>(null);

  // Toast
  showAlert = signal(false);
  alertMessage = signal('');
  alertType = signal<'success' | 'error'>('success');

  filteredSeguimientos = computed(() => {
    let list = this.seguimientos();
    const search = this.searchTerm().toLowerCase();
    const estado = this.selectedEstado();

    if (search) {
      list = list.filter(s =>
        s.nombreCompleto.toLowerCase().includes(search) ||
        s.cedula.includes(search) ||
        s.paquete.toLowerCase().includes(search)
      );
    }
    if (estado !== 'todos') {
      list = list.filter(s => s.estadoSeguimiento === estado);
    }
    return list;
  });

  statsPorContactar = computed(() => this.seguimientos().filter(s => s.estadoSeguimiento === 'seguimiento_pendiente').length);
  statsEnTratamiento = computed(() => this.seguimientos().filter(s => s.estadoSeguimiento === 'en_tratamiento').length);
  statsFinalizados = computed(() => this.seguimientos().filter(s => s.estadoSeguimiento === 'finalizado').length);
  statsTotal = computed(() => this.seguimientos().length);

  ngOnInit() {
    this.loadSeguimientos();
  }

  private loadSeguimientos() {
    this.api.getSeguimientos().subscribe(data => {
      this.seguimientos.set(data as Seguimiento[]);
    });
  }

  private showSuccess(msg: string) {
    this.alertMessage.set(msg);
    this.alertType.set('success');
    this.showAlert.set(true);
    setTimeout(() => this.showAlert.set(false), 3000);
  }

  onSearch(event: Event) {
    this.searchTerm.set((event.target as HTMLInputElement).value);
  }

  onEstadoChange(event: Event) {
    this.selectedEstado.set((event.target as HTMLSelectElement).value);
  }

  // ── Confirmar contactado ──
  askMarcarContactado(seg: Seguimiento) {
    this.contactandoSeg.set(seg);
    this.showConfirmContactado.set(true);
  }

  cancelContactado() {
    this.showConfirmContactado.set(false);
    this.contactandoSeg.set(null);
  }

  confirmarContactado() {
    const seg = this.contactandoSeg();
    if (!seg) return;
    this.api.marcarContactado(seg.id).subscribe(() => {
      this.loadSeguimientos();
      this.cancelContactado();
      this.showSuccess('Paciente marcado como contactado');
    });
  }

  // ── Confirmar finalizar ──
  askFinalizar(seg: Seguimiento) {
    this.finalizandoSeg.set(seg);
    this.showConfirmFinalizar.set(true);
  }

  cancelFinalizar() {
    this.showConfirmFinalizar.set(false);
    this.finalizandoSeg.set(null);
  }

  confirmarFinalizar() {
    const seg = this.finalizandoSeg();
    if (!seg) return;
    this.api.updateSeguimiento(seg.id, { estadoSeguimiento: 'finalizado' }).subscribe(() => {
      this.loadSeguimientos();
      this.cancelFinalizar();
      this.showSuccess('Tratamiento marcado como finalizado');
    });
  }

  // ── Notas ──
  openNotas(seg: Seguimiento) {
    this.selectedSeguimiento.set(seg);
    this.notasTexto.set(seg.notas);
    this.showNotasModal.set(true);
  }

  closeNotas() {
    this.showNotasModal.set(false);
    this.selectedSeguimiento.set(null);
  }

  saveNotas() {
    const seg = this.selectedSeguimiento();
    if (!seg) return;
    this.api.updateSeguimiento(seg.id, { notas: this.notasTexto() }).subscribe(() => {
      this.loadSeguimientos();
      this.closeNotas();
      this.showSuccess('Notas guardadas');
    });
  }

  // ── Edit contact ──
  startEditContact(seg: Seguimiento) {
    this.editingContactId.set(seg.id);
    this.editCelular.set(seg.celular);
    this.editCorreo.set(seg.correo);
  }

  cancelEditContact() {
    this.editingContactId.set(null);
  }

  saveContact() {
    const id = this.editingContactId();
    if (!id) return;
    const celular = this.editCelular().trim();
    const correo = this.editCorreo().trim();
    if (!celular) return;
    this.api.updateSeguimiento(id, { celular, correo }).subscribe(() => {
      this.loadSeguimientos();
      this.editingContactId.set(null);
      this.showSuccess('Contacto actualizado');
    });
  }

  // ── Helpers ──
  getCategoryClass(cat: string): string {
    const map: Record<string, string> = {
      'Nutraceuticos': 'cat-nutra',
      'Nutricion': 'cat-nutri',
      'Detox Ionico': 'cat-detox'
    };
    return map[cat] || '';
  }

  getEstadoLabel(estado: string): string {
    const map: Record<string, string> = {
      'en_tratamiento': 'En tratamiento', 'seguimiento_pendiente': 'Llamar',
      'finalizado': 'Finalizado', 'por_contactar': 'Por contactar',
    };
    return map[estado] || estado;
  }

  getEstadoClass(estado: string): string {
    const map: Record<string, string> = {
      'en_tratamiento': 'estado-tratamiento', 'seguimiento_pendiente': 'estado-llamar',
      'finalizado': 'estado-finalizado', 'por_contactar': 'estado-contactar',
    };
    return map[estado] || '';
  }

  getProgressColor(seg: Seguimiento): string {
    if (seg.estadoSeguimiento === 'finalizado') return 'var(--color-text-muted)';
    if (seg.estadoSeguimiento === 'seguimiento_pendiente') return '#c83232';
    if (seg.porcentajeProgreso > 70) return 'var(--color-secondary)';
    return 'var(--color-primary)';
  }

  formatDate(dateStr: string): string {
    if (!dateStr) return '';
    const d = new Date(dateStr + 'T12:00:00');
    return d.toLocaleDateString('es-ES', { day: '2-digit', month: 'short', year: 'numeric' });
  }

  getDiasRestantesLabel(seg: Seguimiento): string {
    if (seg.diasRestantes <= 0) return 'Finalizado';
    if (seg.diasRestantes <= 30) return `${seg.diasRestantes} dias`;
    const meses = Math.floor(seg.diasRestantes / 30);
    const dias = seg.diasRestantes % 30;
    if (dias === 0) return `${meses} mes${meses > 1 ? 'es' : ''}`;
    return `${meses} mes${meses > 1 ? 'es' : ''} y ${dias} dias`;
  }
}
