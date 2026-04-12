import { Component, signal, computed, inject, OnInit } from '@angular/core';
import { ApiService } from '../../services/api.service';
import { AuthService } from '../../services/auth.service';

interface Venta {
  id: string;
  nombreCompleto: string;
  cedula: string;
  celular: string;
  correo: string;
  paquete: string;
  paqueteId?: string;
  categoria: string;
  monto: number;
  metodoPago: string;
  abono: number;
  pendiente: number;
  fechaCompromiso: string;
  duracionMeses: number;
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
  createdAt: any;
}

const DESCUENTO_FIJO = 200000;

const TABLA_CON_BASICO = [
  { min: 1200000, max: 2300000, rate: 0.07 },
  { min: 2300000, max: 3000000, rate: 0.10 },
  { min: 3001000, max: 4000000, rate: 0.12 },
  { min: 4001000, max: Infinity, rate: 0.15 },
];

const TABLA_SIN_BASICO = [
  { min: 1400000, max: 1900000, rate: 0.09 },
  { min: 1901000, max: 2700000, rate: 0.14 },
  { min: 2701000, max: 3850000, rate: 0.16 },
  { min: 3851000, max: Infinity, rate: 0.20 },
];

interface Paquete {
  id: string;
  nombre: string;
  categoria: string;
}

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
  selectedCategory = signal('todas');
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

  paquetesDisponibles = signal<Paquete[]>([]);

  // Form state
  formNombre = signal('');
  formCedula = signal('');
  formCelular = signal('');
  formCorreo = signal('');
  formPaqueteId = signal('');
  formValor = signal(0);
  formMetodoPago = signal('');
  formAbono = signal(0);
  formDuracion = signal(0);
  formFechaVenta = signal(new Date().toISOString().split('T')[0]);
  formFechaCompromiso = signal('');
  formComisionPorcentaje = signal(0);
  formBaseComisionable = signal(0);

  formPaqueteSeleccionado = computed(() =>
    this.paquetesDisponibles().find(p => p.id === this.formPaqueteId()) ?? null
  );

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
    const paquete = this.formPaqueteId();
    const valor = this.formValor();
    const metodo = this.formMetodoPago();
    const abono = this.formAbono();
    const pendiente = this.formPendiente();
    const fechaCompromiso = this.formFechaCompromiso();
    const duracion = this.formDuracion();
    const fechaVenta = this.formFechaVenta();
    if (!nombre || !cedula || !celular || !paquete || !metodo || !fechaVenta || !duracion || valor <= 0 || abono < 0) return false;
    if (pendiente > 0 && !fechaCompromiso) return false;
    return true;
  });

  allSales = signal<Venta[]>([]);

  filteredSales = computed(() => {
    let sales = this.allSales();
    const search = this.searchTerm().toLowerCase();
    const cat = this.selectedCategory();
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
        s.paquete.toLowerCase().includes(search) ||
        s.id.toLowerCase().includes(search)
      );
    }
    if (cat !== 'todas') {
      sales = sales.filter(s => s.categoria === cat);
    }
    if (status !== 'todos') {
      sales = sales.filter(s => s.estado === status);
    }
    return sales;
  });

  totalFiltered = computed(() =>
    this.filteredSales().reduce((sum, s) => sum + s.monto, 0)
  );

  ngOnInit() {
    this.loadVentas();
    this.loadPaquetes();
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
  }

  private loadPaquetes() {
    this.api.getPaquetes({}).subscribe(paquetes => {
      this.paquetesDisponibles.set(
        paquetes.filter((p: any) => p.activo).map((p: any) => ({
          id: p.id,
          nombre: p.nombre,
          categoria: p.categoria,
        }))
      );
    });
  }

  onSearch(event: Event) {
    this.searchTerm.set((event.target as HTMLInputElement).value);
  }

  onCategoryChange(event: Event) {
    this.selectedCategory.set((event.target as HTMLSelectElement).value);
  }

  onStatusChange(event: Event) {
    this.selectedStatus.set((event.target as HTMLSelectElement).value);
  }

  // ── Crear ──
  openNewModal() {
    this.editingVenta.set(null);
    this.resetForm();
    this.showModal.set(true);
  }

  // ── Ver ──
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

  // ── Abonos ──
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
    // El % se determina por el valor PAGADO acumulado
    for (const rango of tabla) {
      if (monto >= rango.min && monto <= rango.max) {
        return rango.rate;
      }
    }
    // De $0 a antes del primer rango de la tabla: 5%
    if (monto < tabla[0].min) return 0.05;
    return 0;
  }

  calcularBaseComisionable(monto: number, metodoPago: string): number {
    let base = monto;
    // 1. Restar 10% del total si la venta es por Plataformas
    if (metodoPago === 'Plataformas') {
      base = base - Math.round(monto * 0.10);
    }
    // 2. Restar $200k (gastos legales) si supera $500k
    if (monto > 500000) {
      base = base - 200000;
    }
    return Math.max(0, base);
  }

  // ── Editar ──
  openEditModal(venta: Venta) {
    this.editingVenta.set(venta);
    this.formNombre.set(venta.nombreCompleto || '');
    this.formCedula.set(venta.cedula || '');
    this.formCelular.set(venta.celular || '');
    this.formCorreo.set(venta.correo || '');
    this.formPaqueteId.set(venta.paqueteId || '');
    this.formValor.set(venta.monto || 0);
    this.formMetodoPago.set(venta.metodoPago || '');
    this.formAbono.set(venta.abono || 0);
    this.formDuracion.set(Number(venta.duracionMeses) || 0);
    this.formFechaVenta.set(venta.fecha || '');
    this.formFechaCompromiso.set(venta.fechaCompromiso || '');
    this.formComisionPorcentaje.set(venta.comisionPorcentaje || 0);
    this.formBaseComisionable.set(venta.baseComisionable || 0);
    this.showAbonoForm.set(false);
    this.showModal.set(true);
    this.loadAbonos(venta.id);
  }

  autoCalcComision() {
    // Comisión basada en el valor pagado (abono acumulado), no en el valor del paquete
    const abono = this.formAbono();
    const metodo = this.formMetodoPago();
    this.formComisionPorcentaje.set(this.calcularComisionPorcentaje(abono));
    this.formBaseComisionable.set(this.calcularBaseComisionable(abono, metodo));
  }

  // ── Eliminar ──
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

  onPaqueteChange(event: Event) {
    const id = (event.target as HTMLSelectElement).value;
    this.formPaqueteId.set(id);
  }

  onValorChange(event: Event) {
    const val = Number((event.target as HTMLInputElement).value) || 0;
    this.formValor.set(Math.max(0, val));
    if (this.formAbono() > val) {
      this.formAbono.set(val);
    }
  }

  onAbonoChange(event: Event) {
    const val = Number((event.target as HTMLInputElement).value) || 0;
    const max = this.formTotal();
    this.formAbono.set(Math.min(Math.max(0, val), max));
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

    const paq = this.formPaqueteSeleccionado()!;
    const abono = this.formAbono();
    const pendiente = this.formPendiente();
    const editing = this.editingVenta();

    if (editing) {
      const data = {
        nombreCompleto: this.formNombre().trim(),
        cedula: this.formCedula().trim(),
        celular: this.formCelular().trim(),
        correo: this.formCorreo().trim(),
        paqueteId: paq.id,
        paquete: paq.nombre,
        categoria: paq.categoria,
        monto: this.formValor(),
        metodoPago: this.formMetodoPago(),
        abono,
        duracionMeses: this.formDuracion(),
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
      // Comisión basada en el valor pagado (abono), no en el valor total del paquete
      const abonoPagado = this.formAbono();
      const comisionPorcentaje = this.calcularComisionPorcentaje(abonoPagado);
      const baseComisionable = this.calcularBaseComisionable(abonoPagado, this.formMetodoPago());
      const data = {
        nombreCompleto: this.formNombre().trim(),
        cedula: this.formCedula().trim(),
        celular: this.formCelular().trim(),
        correo: this.formCorreo().trim(),
        paqueteId: paq.id,
        paquete: paq.nombre,
        categoria: paq.categoria,
        monto: this.formValor(),
        metodoPago: this.formMetodoPago(),
        abono,
        fecha: this.formFechaVenta(),
        duracionMeses: this.formDuracion(),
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
    this.formPaqueteId.set('');
    this.formValor.set(0);
    this.formMetodoPago.set('');
    this.formAbono.set(0);
    this.formDuracion.set(0);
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
    const metodos = ['Efectivo', 'TC', 'TD', 'Plataformas'];
    const paquetes = this.paquetesDisponibles();

    if (!paquetes.length) {
      this.showErrorAlert('No hay paquetes disponibles. Cree uno primero.');
      return;
    }

    const paq = paquetes[Math.floor(Math.random() * paquetes.length)];
    const cliente = clientes[Math.floor(Math.random() * clientes.length)];
    const metodo = metodos[Math.floor(Math.random() * metodos.length)];
    const cedula = String(10000000 + Math.floor(Math.random() * 90000000));
    const celular = '3' + String(100000000 + Math.floor(Math.random() * 900000000));

    const duraciones = [3, 4, 6];
    const duracion = duraciones[Math.floor(Math.random() * duraciones.length)];
    const valoresVenta = [1500000, 2000000, 2500000, 3000000, 3500000, 4000000, 5000000];
    const valorTotal = valoresVenta[Math.floor(Math.random() * valoresVenta.length)];

    // Abono parcial: entre 30% y 80% del valor total
    const porcentajeAbono = 0.3 + Math.random() * 0.5;
    const abono = Math.round((valorTotal * porcentajeAbono) / 10000) * 10000;

    // Comisión basada en el abono (valor pagado), no en el total
    const comisionPorcentaje = this.calcularComisionPorcentaje(abono);
    const baseComisionable = this.calcularBaseComisionable(abono, metodo);

    // Fecha compromiso: 15-30 días después
    const fechaHoy = new Date();
    const fechaCompromiso = new Date(fechaHoy);
    fechaCompromiso.setDate(fechaCompromiso.getDate() + 15 + Math.floor(Math.random() * 16));

    const data = {
      nombreCompleto: cliente.nombre,
      cedula,
      celular,
      correo: cliente.correo,
      paqueteId: paq.id,
      paquete: paq.nombre,
      categoria: paq.categoria,
      monto: valorTotal,
      metodoPago: metodo,
      abono,
      fecha: fechaHoy.toISOString().split('T')[0],
      duracionMeses: duracion,
      comisionPorcentaje,
      baseComisionable,
      fechaCompromiso: fechaCompromiso.toISOString().split('T')[0],
    };

    this.api.createVenta(data).subscribe({
      next: () => {
        this.loadVentas();
        this.showSuccessAlert(`Venta de prueba: ${cliente.nombre} — ${paq.nombre} ($${valorTotal.toLocaleString('es-ES')}, abono $${abono.toLocaleString('es-ES')})`);
      },
      error: () => this.showErrorAlert('Error al crear venta de prueba')
    });
  }

  getCategoryClass(cat: string): string {
    const map: Record<string, string> = {
      'Nutraceuticos': 'cat-nutra',
      'Fisioterapia': 'cat-fisio',
      'Nutricion': 'cat-nutri',
      'Sueroterapia': 'cat-suero'
    };
    return map[cat] || '';
  }

  getStatusClass(estado: string): string {
    return estado === 'completada' ? 'status-completed' : 'status-pending';
  }

  getMetodoClass(metodo: string): string {
    const map: Record<string, string> = {
      'TC': 'metodo-tc',
      'TD': 'metodo-td',
      'Efectivo': 'metodo-efectivo',
      'Plataformas': 'metodo-plataformas'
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
