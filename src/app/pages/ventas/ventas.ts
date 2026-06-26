import { Component, signal, computed, inject, OnInit } from '@angular/core';
import { ApiService } from '../../services/api.service';
import { AuthService } from '../../services/auth.service';

interface Venta {
  id: string;
  nombreCompleto: string;
  cedula: string;
  celular: string;
  correo: string;
  monto: number;
  metodoPago: string;
  abono: number;
  pendiente: number;
  fechaCompromiso: string;
  fecha: string;
  estado: string;
  comisionPorcentaje?: number;
  baseComisionable?: number;
}

interface Abono {
  id: string;
  ventaId: string;
  monto: number;
  fecha: string;
  metodoPago: string;
  comisionPorcentaje: number;
  valorComisionable?: number;
  comisionValor: number;
  ventaNombreCompleto?: string;
  createdAt: any;
}

const TABLA_CON_BASICO = [
  { min: 0, max: 2700000, rate: 0.12 },
  { min: 2700001, max: 3800000, rate: 0.15 },
  { min: 3800001, max: Infinity, rate: 0.18 },
];

const TABLA_SIN_BASICO = [
  { min: 0, max: 2700000, rate: 0.15 },
  { min: 2700001, max: 3800000, rate: 0.18 },
  { min: 3800001, max: Infinity, rate: 0.20 },
];

@Component({
  selector: 'app-ventas',
  templateUrl: './ventas.html',
  styleUrl: './ventas.scss'
})
export class Ventas implements OnInit {
  private api = inject(ApiService);
  private auth = inject(AuthService);

  tipoComision = computed(() => this.auth.user()?.tipoContrato || 'sin_basico');

  searchTerm = signal('');
  selectedStatus = signal('todos');
  quincenas = this.buildQuincenas();
  quincenaSeleccionada = signal('todas');
  fechaDesde = signal('');
  fechaHasta = signal('');
  showModal = signal(false);
  loading = signal(false);

  // View modal
  showViewModal = signal(false);
  viewingVenta = signal<Venta | null>(null);
  viewingAbonos = signal<Abono[]>([]);
  loadingAbonos = signal(false);

  // Abono form
  showAbonoForm = signal(false);
  abonoMonto = signal(0);
  abonoFecha = signal(new Date().toISOString().split('T')[0]);
  abonoMetodoPago = signal('');
  savingAbono = signal(false);

  // Delete confirm
  showConfirmDelete = signal(false);
  deletingVenta = signal<Venta | null>(null);

  // Edit state
  editingVenta = signal<Venta | null>(null);

  // Form state
  formNombre = signal('');
  formCedula = signal('');
  formCelular = signal('');
  formCorreo = signal('');
  formValor = signal(0);
  formMetodoPago = signal('');
  formAbono = signal(0);
  formFechaVenta = signal(new Date().toISOString().split('T')[0]);
  formFechaCompromiso = signal('');
  formComisionPorcentaje = signal(0);
  formBaseComisionable = signal(0);

  formTotal = computed(() => this.formValor());

  formPendiente = computed(() => {
    const total = this.formTotal();
    const abono = this.formAbono();
    return Math.max(0, total - abono);
  });

  formIsValid = computed(() => {
    const nombre = this.formNombre().trim();
    const cedula = this.formCedula().trim();
    const celular = this.formCelular().trim();
    const valor = this.formValor();
    const metodo = this.formMetodoPago();
    const abono = this.formAbono();
    const pendiente = this.formPendiente();
    const fechaCompromiso = this.formFechaCompromiso();
    const fechaVenta = this.formFechaVenta();
    if (!nombre || !cedula || !celular || !metodo || !fechaVenta || valor <= 0 || abono < 0) return false;
    if (pendiente > 0 && !fechaCompromiso) return false;
    return true;
  });

  allSales = signal<Venta[]>([]);
  allAbonos = signal<Abono[]>([]);

  filteredSales = computed(() => {
    let sales = this.allSales();
    const search = this.searchTerm().toLowerCase();
    const status = this.selectedStatus();

    // Filtro quincena
    const qId = this.quincenaSeleccionada();
    if (qId !== 'todas') {
      const q = this.quincenas.find(x => x.id === qId);
      if (q) {
        sales = sales.filter(s => s.fecha >= q.desde && s.fecha <= q.hasta);
      }
    }

    // Filtro adicional de fechas
    const desde = this.fechaDesde();
    const hasta = this.fechaHasta();
    if (desde) {
      sales = sales.filter(s => s.fecha >= desde);
    }
    if (hasta) {
      sales = sales.filter(s => s.fecha <= hasta);
    }
    if (search) {
      sales = sales.filter(s =>
        s.nombreCompleto.toLowerCase().includes(search) ||
        s.cedula.includes(search) ||
        s.id.toLowerCase().includes(search)
      );
    }
    if (status !== 'todos') {
      sales = sales.filter(s => s.estado === status);
    }
    return sales;
  });

  // Volumen total contratado de las ventas filtradas (incluye lo pendiente por pagar)
  totalFiltered = computed(() =>
    this.filteredSales().reduce((sum, s) => sum + s.monto, 0)
  );

  totalPendiente = computed(() =>
    this.filteredSales().reduce((sum, s) => sum + (s.pendiente || 0), 0)
  );

  // Ventana de fechas activa: quincena seleccionada acotada por el filtro adicional.
  // Vacio = sin limite (cuando se selecciona "Todas las fechas").
  private periodoDesde = computed(() => {
    let desde = '';
    const qId = this.quincenaSeleccionada();
    if (qId !== 'todas') {
      const q = this.quincenas.find(x => x.id === qId);
      if (q) desde = q.desde;
    }
    const extra = this.fechaDesde();
    if (extra && (!desde || extra > desde)) desde = extra;
    return desde;
  });

  private periodoHasta = computed(() => {
    let hasta = '';
    const qId = this.quincenaSeleccionada();
    if (qId !== 'todas') {
      const q = this.quincenas.find(x => x.id === qId);
      if (q) hasta = q.hasta;
    }
    const extra = this.fechaHasta();
    if (extra && (!hasta || extra < hasta)) hasta = extra;
    return hasta;
  });

  // Recibido = dinero que efectivamente ingreso en el periodo. Se suman los abonos por
  // SU PROPIA fecha de abono (no por la fecha de la venta), igual que en Comisiones:
  // un abono cuenta en el mes en que entro aunque la venta sea de otro mes.
  abonosDelPeriodo = computed(() => {
    const desde = this.periodoDesde();
    const hasta = this.periodoHasta();
    const search = this.searchTerm().toLowerCase();
    return this.allAbonos().filter(a => {
      if (desde && (!a.fecha || a.fecha < desde)) return false;
      if (hasta && (!a.fecha || a.fecha > hasta)) return false;
      if (search) {
        const nombre = (a.ventaNombreCompleto || '').toLowerCase();
        const vid = (a.ventaId || '').toLowerCase();
        if (!nombre.includes(search) && !vid.includes(search)) return false;
      }
      return true;
    });
  });

  totalAbonado = computed(() =>
    this.abonosDelPeriodo().reduce((sum, a) => sum + (a.monto || 0), 0)
  );

  ngOnInit() {
    this.loadVentas();
  }

  private loadVentas() {
    this.loading.set(true);
    this.api.getVentas().subscribe({
      next: (res) => {
        this.allSales.set(res.ventas || []);
        this.loading.set(false);
      },
      error: () => this.loading.set(false)
    });
    this.loadAllAbonos();
  }

  // Todos los abonos del usuario, para calcular el "Recibido" por fecha de abono.
  private loadAllAbonos() {
    this.api.getAbonosByUser().subscribe({
      next: (abonos) => this.allAbonos.set(abonos || []),
      error: () => this.allAbonos.set([])
    });
  }

  onSearch(event: Event) {
    this.searchTerm.set((event.target as HTMLInputElement).value);
  }

  onStatusChange(event: Event) {
    this.selectedStatus.set((event.target as HTMLSelectElement).value);
  }

  // â”€â”€ Crear â”€â”€
  openNewModal() {
    this.editingVenta.set(null);
    this.resetForm();
    this.showModal.set(true);
  }

  // â”€â”€ Ver â”€â”€
  viewVenta(venta: Venta) {
    this.viewingVenta.set(venta);
    this.showViewModal.set(true);
    this.showAbonoForm.set(false);
    this.loadAbonos(venta.id);
  }

  private loadAbonos(ventaId: string) {
    this.loadingAbonos.set(true);
    this.api.getAbonosByVenta(ventaId).subscribe({
      next: (abonos) => {
        this.viewingAbonos.set(abonos);
        this.loadingAbonos.set(false);
      },
      error: () => {
        this.viewingAbonos.set([]);
        this.loadingAbonos.set(false);
      }
    });
  }

  closeViewModal() {
    this.showViewModal.set(false);
    this.viewingVenta.set(null);
    this.viewingAbonos.set([]);
    this.showAbonoForm.set(false);
  }

  // â”€â”€ Abonos â”€â”€
  openAbonoForm() {
    this.abonoMonto.set(0);
    this.abonoFecha.set(new Date().toISOString().split('T')[0]);
    this.abonoMetodoPago.set('');
    this.showAbonoForm.set(true);
  }

  cancelAbonoForm() {
    this.showAbonoForm.set(false);
  }

  onAbonoMontoChange(event: Event) {
    const val = Number((event.target as HTMLInputElement).value) || 0;
    const max = this.currentPendiente();
    this.abonoMonto.set(Math.min(Math.max(0, val), max));
  }

  // La venta activa es la que estamos viendo o editando
  currentVenta = computed(() => this.viewingVenta() || this.editingVenta());

  // Pendiente real: si estamos editando usa los valores del formulario
  currentPendiente = computed(() => {
    if (this.editingVenta()) {
      return Math.max(0, this.formValor() - this.formAbono());
    }
    const venta = this.viewingVenta();
    return venta ? venta.pendiente : 0;
  });

  abonoIsValid = computed(() => {
    const venta = this.currentVenta();
    if (!venta) return false;
    const monto = this.abonoMonto();
    const metodo = this.abonoMetodoPago();
    const fecha = this.abonoFecha();
    const pendiente = this.currentPendiente();
    return monto > 0 && monto <= pendiente && !!metodo && !!fecha;
  });

  saveAbono() {
    const venta = this.currentVenta();
    if (!venta || !this.abonoIsValid()) return;

    this.savingAbono.set(true);

    const createAbono = () => {
      this.api.createAbono(venta.id, {
        monto: this.abonoMonto(),
        fecha: this.abonoFecha(),
        metodoPago: this.abonoMetodoPago()
      }).subscribe({
        next: () => {
          this.savingAbono.set(false);
          this.showAbonoForm.set(false);
          this.showSuccessAlert('Abono registrado correctamente');
          this.refreshCurrentVenta(venta.id);
        },
        error: (err) => {
          this.savingAbono.set(false);
          this.showErrorAlert(err?.error?.error || 'Error al registrar el abono');
        }
      });
    };

    // Si estamos editando, guardar la venta primero para que el backend
    // tenga comisionPorcentaje y baseComisionable actualizados
    if (this.editingVenta()) {
      this.api.updateVenta(venta.id, {
        comisionPorcentaje: this.formComisionPorcentaje(),
        baseComisionable: this.formBaseComisionable(),
        monto: this.formValor(),
      }).subscribe({
        next: () => createAbono(),
        error: () => {
          this.savingAbono.set(false);
          this.showErrorAlert('Error al guardar la venta antes del abono');
        }
      });
    } else {
      createAbono();
    }
  }

  deleteAbono(abono: Abono) {
    const venta = this.currentVenta();
    if (!venta) return;
    this.api.deleteAbono(abono.id).subscribe({
      next: () => {
        this.showSuccessAlert('Abono eliminado');
        this.refreshCurrentVenta(venta.id);
      },
      error: () => this.showErrorAlert('Error al eliminar el abono')
    });
  }

  // â”€â”€ Editar abono (inline en la lista) â”€â”€
  editingAbonoId = signal<string | null>(null);
  editAbonoMonto = signal(0);
  editAbonoFecha = signal('');
  editAbonoMetodo = signal('');
  savingAbonoEdit = signal(false);

  editAbonoValid = computed(() =>
    this.editAbonoMonto() > 0 && !!this.editAbonoFecha() && !!this.editAbonoMetodo()
  );

  openEditAbono(abono: Abono) {
    this.editingAbonoId.set(abono.id);
    this.editAbonoMonto.set(abono.monto);
    this.editAbonoFecha.set(abono.fecha);
    this.editAbonoMetodo.set(abono.metodoPago);
  }

  cancelEditAbono() {
    this.editingAbonoId.set(null);
    this.savingAbonoEdit.set(false);
  }

  saveEditAbono(abono: Abono) {
    const venta = this.currentVenta();
    if (!venta || !this.editAbonoValid()) return;
    this.savingAbonoEdit.set(true);
    this.api.updateAbono(abono.id, {
      monto: this.editAbonoMonto(),
      fecha: this.editAbonoFecha(),
      metodoPago: this.editAbonoMetodo()
    }).subscribe({
      next: () => {
        this.savingAbonoEdit.set(false);
        this.editingAbonoId.set(null);
        this.showSuccessAlert('Abono actualizado y comisiones recalculadas');
        this.refreshCurrentVenta(venta.id);
      },
      error: (err) => {
        this.savingAbonoEdit.set(false);
        this.showErrorAlert(err?.error?.error || 'Error al actualizar el abono');
      }
    });
  }

  private refreshCurrentVenta(ventaId: string) {
    // Refrescar abonos
    this.loadAbonos(ventaId);
    // Refrescar la venta para obtener pendiente/abono/estado actualizados
    this.loadVentas();
    // Refrescar el objeto de la venta actual en el modal
    this.api.getVentas().subscribe(res => {
      const fresh = (res.ventas || []).find((v: Venta) => v.id === ventaId);
      if (fresh) {
        if (this.editingVenta()) {
          this.editingVenta.set(fresh);
          this.formAbono.set(fresh.abono);
          this.formComisionPorcentaje.set(fresh.comisionPorcentaje || 0);
          this.formBaseComisionable.set(fresh.baseComisionable || 0);
        }
        if (this.viewingVenta()) {
          this.viewingVenta.set(fresh);
        }
      }
    });
  }

  calcularComisionPorcentaje(monto: number): number {
    if (monto <= 0) return 0;
    const tipo = this.tipoComision();
    const tabla = tipo === 'con_basico' ? TABLA_CON_BASICO : TABLA_SIN_BASICO;
    for (const rango of tabla) {
      if (monto >= rango.min && monto <= rango.max) {
        return rango.rate;
      }
    }
    return 0;
  }

  calcularBaseComisionable(monto: number, metodoPago: string): number {
    // Addi: 30% (unico descuento). Cualquier otro metodo: 10%.
    const pct = metodoPago === 'Addi' ? 0.30 : 0.10;
    return Math.max(0, monto - Math.round(monto * pct));
  }

  // â”€â”€ Editar â”€â”€
  openEditModal(venta: Venta) {
    this.editingVenta.set(venta);
    this.formNombre.set(venta.nombreCompleto || '');
    this.formCedula.set(venta.cedula || '');
    this.formCelular.set(venta.celular || '');
    this.formCorreo.set(venta.correo || '');
    this.formValor.set(venta.monto || 0);
    this.formMetodoPago.set(venta.metodoPago || '');
    this.formAbono.set(venta.abono || 0);
    this.formFechaVenta.set(venta.fecha || '');
    this.formFechaCompromiso.set(venta.fechaCompromiso || '');
    this.formComisionPorcentaje.set(venta.comisionPorcentaje || 0);
    this.formBaseComisionable.set(venta.baseComisionable || 0);
    this.showAbonoForm.set(false);
    this.showModal.set(true);
    this.loadAbonos(venta.id);
  }

  autoCalcComision() {
    // Si estamos editando y hay abonos reales, sumar el valor comisionable de cada uno
    // (descuento segun el metodo de pago de cada abono)
    const abonos = this.viewingAbonos();
    let base: number;
    if (this.editingVenta() && abonos.length > 0) {
      base = abonos.reduce((s, a) => {
        const pct = a.metodoPago === 'Addi' ? 0.30 : 0.10;
        return s + Math.max(0, a.monto - Math.round(a.monto * pct));
      }, 0);
    } else {
      // Estimacion para una nueva venta: solo el abono inicial con el metodo del form
      base = this.calcularBaseComisionable(this.formAbono(), this.formMetodoPago());
    }
    this.formBaseComisionable.set(base);
    this.formComisionPorcentaje.set(this.calcularComisionPorcentaje(base));
  }

  // â”€â”€ Eliminar â”€â”€
  confirmDelete(venta: Venta) {
    this.deletingVenta.set(venta);
    this.showConfirmDelete.set(true);
  }

  cancelDelete() {
    this.showConfirmDelete.set(false);
    this.deletingVenta.set(null);
  }

  deleteVenta() {
    const venta = this.deletingVenta();
    if (!venta) return;
    this.api.deleteVenta(venta.id).subscribe({
      next: () => {
        this.loadVentas();
        this.cancelDelete();
        this.showSuccessAlert('Venta eliminada correctamente');
      },
      error: () => this.showErrorAlert('Error al eliminar la venta')
    });
  }

  closeModal() {
    this.showModal.set(false);
    this.editingVenta.set(null);
    this.viewingAbonos.set([]);
    this.showAbonoForm.set(false);
  }

  onValorChange(event: Event) {
    const raw = (event.target as HTMLInputElement).value.replace(/\D/g, '');
    const val = raw ? parseInt(raw, 10) : 0;
    this.formValor.set(Math.max(0, val));
  }

  onAbonoChange(event: Event) {
    const raw = (event.target as HTMLInputElement).value.replace(/\D/g, '');
    const val = raw ? parseInt(raw, 10) : 0;
    this.formAbono.set(Math.max(0, val));
  }

  // Alertas
  showAlert = signal(false);
  alertMessage = signal('');
  alertType = signal<'success' | 'error'>('success');

  private showSuccessAlert(message: string) {
    this.alertMessage.set(message);
    this.alertType.set('success');
    this.showAlert.set(true);
    setTimeout(() => this.showAlert.set(false), 3000);
  }

  private showErrorAlert(message: string) {
    this.alertMessage.set(message);
    this.alertType.set('error');
    this.showAlert.set(true);
    setTimeout(() => this.showAlert.set(false), 4000);
  }

  saveVenta() {
    if (!this.formIsValid()) return;

    const abono = this.formAbono();
    const pendiente = this.formPendiente();
    const editing = this.editingVenta();

    if (editing) {
      const data = {
        nombreCompleto: this.formNombre().trim(),
        cedula: this.formCedula().trim(),
        celular: this.formCelular().trim(),
        correo: this.formCorreo().trim(),
        monto: this.formValor(),
        metodoPago: this.formMetodoPago(),
        abono,
        fecha: this.formFechaVenta(),
        comisionPorcentaje: this.formComisionPorcentaje(),
        baseComisionable: this.formBaseComisionable(),
        fechaCompromiso: pendiente > 0 ? this.formFechaCompromiso() : '',
      };
      this.api.updateVenta(editing.id, data).subscribe({
        next: () => {
          this.loadVentas();
          this.closeModal();
          this.showSuccessAlert('Venta actualizada correctamente');
        },
        error: () => this.showErrorAlert('Error al actualizar la venta')
      });
    } else {
      const baseComisionable = this.calcularBaseComisionable(abono, this.formMetodoPago());
      const comisionPorcentaje = this.calcularComisionPorcentaje(baseComisionable);
      const data = {
        nombreCompleto: this.formNombre().trim(),
        cedula: this.formCedula().trim(),
        celular: this.formCelular().trim(),
        correo: this.formCorreo().trim(),
        monto: this.formValor(),
        metodoPago: this.formMetodoPago(),
        abono,
        fecha: this.formFechaVenta(),
        comisionPorcentaje,
        baseComisionable,
        fechaCompromiso: pendiente > 0 ? this.formFechaCompromiso() : '',
      };
      this.api.createVenta(data).subscribe({
        next: () => {
          this.loadVentas();
          this.closeModal();
          this.showSuccessAlert('Venta registrada correctamente');
        },
        error: () => this.showErrorAlert('Error al registrar la venta')
      });
    }
  }

  private resetForm() {
    this.formNombre.set('');
    this.formCedula.set('');
    this.formCelular.set('');
    this.formCorreo.set('');
    this.formValor.set(0);
    this.formMetodoPago.set('');
    this.formAbono.set(0);
    this.formFechaVenta.set(new Date().toISOString().split('T')[0]);
    this.formFechaCompromiso.set('');
    this.formComisionPorcentaje.set(0);
    this.formBaseComisionable.set(0);
  }

  crearVentaPrueba() {
    const clientes = [
      { nombre: 'Maria Gonzalez', correo: 'maria.gonzalez@email.com' },
      { nombre: 'Carlos Mendez', correo: 'carlos.mendez@email.com' },
      { nombre: 'Ana Rodriguez', correo: 'ana.rodriguez@email.com' },
      { nombre: 'Luis Perez', correo: 'luis.perez@email.com' },
      { nombre: 'Rosa Martinez', correo: 'rosa.martinez@email.com' },
      { nombre: 'Pedro Sanchez', correo: 'pedro.sanchez@email.com' },
      { nombre: 'Laura Torres', correo: 'laura.torres@email.com' },
      { nombre: 'Jorge Diaz', correo: 'jorge.diaz@email.com' },
    ];
    const metodos = ['Efectivo', 'TC', 'TD', 'Plataformas', 'Addi'];

    const cliente = clientes[Math.floor(Math.random() * clientes.length)];
    const metodo = metodos[Math.floor(Math.random() * metodos.length)];
    const cedula = String(10000000 + Math.floor(Math.random() * 90000000));
    const celular = '3' + String(100000000 + Math.floor(Math.random() * 900000000));

    const valoresVenta = [1500000, 2000000, 2500000, 3000000, 3500000, 4000000, 5000000];
    const valorTotal = valoresVenta[Math.floor(Math.random() * valoresVenta.length)];

    const porcentajeAbono = 0.3 + Math.random() * 0.5;
    const abono = Math.round((valorTotal * porcentajeAbono) / 10000) * 10000;

    const baseComisionable = this.calcularBaseComisionable(abono, metodo);
    const comisionPorcentaje = this.calcularComisionPorcentaje(baseComisionable);

    const fechaHoy = new Date();
    const fechaCompromiso = new Date(fechaHoy);
    fechaCompromiso.setDate(fechaCompromiso.getDate() + 15 + Math.floor(Math.random() * 16));

    const data = {
      nombreCompleto: cliente.nombre,
      cedula,
      celular,
      correo: cliente.correo,
      monto: valorTotal,
      metodoPago: metodo,
      abono,
      fecha: fechaHoy.toISOString().split('T')[0],
      comisionPorcentaje,
      baseComisionable,
      fechaCompromiso: fechaCompromiso.toISOString().split('T')[0],
    };

    this.api.createVenta(data).subscribe({
      next: () => {
        this.loadVentas();
        this.showSuccessAlert(`Venta de prueba: ${cliente.nombre} ($${valorTotal.toLocaleString('es-ES')}, abono $${abono.toLocaleString('es-ES')})`);
      },
      error: () => this.showErrorAlert('Error al crear venta de prueba')
    });
  }

  getStatusClass(estado: string): string {
    return estado === 'completada' ? 'status-completed' : 'status-pending';
  }

  getMetodoClass(metodo: string): string {
    const map: Record<string, string> = {
      'TC': 'metodo-tc',
      'TD': 'metodo-td',
      'Efectivo': 'metodo-efectivo',
      'Plataformas': 'metodo-plataformas',
      'Addi': 'metodo-addi'
    };
    return map[metodo] || '';
  }

  onQuincenaChange(event: Event) {
    this.quincenaSeleccionada.set((event.target as HTMLSelectElement).value);
    this.fechaDesde.set('');
    this.fechaHasta.set('');
  }

  private buildQuincenas() {
    const quincenas: { id: string; label: string; desde: string; hasta: string }[] = [];
    const now = new Date();
    const meses = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];

    for (let i = 0; i < 13; i++) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const year = d.getFullYear();
      const month = d.getMonth();
      const mm = String(month + 1).padStart(2, '0');
      const ultimoDia = new Date(year, month + 1, 0).getDate();
      const mesLabel = meses[month];

      quincenas.push({
        id: `${year}-${mm}-full`,
        label: `${mesLabel} ${year} (Mes completo)`,
        desde: `${year}-${mm}-01`,
        hasta: `${year}-${mm}-${ultimoDia}`,
      });
      quincenas.push({
        id: `${year}-${mm}-q2`,
        label: `${mesLabel} ${year} (2da quincena: 16-${ultimoDia})`,
        desde: `${year}-${mm}-16`,
        hasta: `${year}-${mm}-${ultimoDia}`,
      });
      quincenas.push({
        id: `${year}-${mm}-q1`,
        label: `${mesLabel} ${year} (1ra quincena: 1-15)`,
        desde: `${year}-${mm}-01`,
        hasta: `${year}-${mm}-15`,
      });
    }
    return quincenas;
  }
}

