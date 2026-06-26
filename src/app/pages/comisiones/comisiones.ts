import { Component, signal, computed, inject, OnInit } from '@angular/core';
import { ApiService } from '../../services/api.service';
import { AuthService } from '../../services/auth.service';

interface Abono {
  id: string;
  ventaId: string;
  userId: string;
  monto: number;
  fecha: string;
  metodoPago: string;
  comisionPorcentaje: number;
  valorComisionable: number;
  comisionValor: number;
  ventaNombreCompleto: string;
  ventaPaquete: string;
  ventaMontoTotal: number;
  ventaMetodoPago?: string;
}

const BASICO = 700000;

// Rangos de comision por base comisionable (referencia informativa)
const COMISIONES_CON_BASICO = [
  { min: 0, max: 2700000, rate: 0.12 },
  { min: 2700001, max: 3800000, rate: 0.15 },
  { min: 3800001, max: Infinity, rate: 0.18 },
];

const COMISIONES_SIN_BASICO = [
  { min: 0, max: 2700000, rate: 0.15 },
  { min: 2700001, max: 3800000, rate: 0.18 },
  { min: 3800001, max: Infinity, rate: 0.20 },
];

// Bonos MENSUALES (sobre ingreso neto del mes: dinero ingresado -10% plano, todos los metodos).
// Aplica igual para con_basico y sin_basico.
const BONOS_MENSUALES = [
  { meta: 35000000, bono: 1000000 },
  { meta: 45000000, bono: 1500000 },
  { meta: 55000000, bono: 2000000 },
];

interface Quincena {
  id: string;
  label: string;
  desde: string;
  hasta: string;
  tipo: '1ra_quincena' | '2da_quincena';
}

@Component({
  selector: 'app-comisiones',
  templateUrl: './comisiones.html',
  styleUrl: './comisiones.scss'
})
export class Comisiones implements OnInit {
  private api = inject(ApiService);
  private auth = inject(AuthService);

  tipoComision = computed(() => this.auth.user()?.tipoContrato || 'sin_basico');

  modoVista = signal<'quincena' | 'calendario'>('quincena');

  // --- Modo Quincena ---
  quincenas: Quincena[] = this.buildQuincenas();
  quincenaSeleccionada = signal(this.getDefaultQuincena());
  fechaDesde = signal('');
  fechaHasta = signal('');
  allAbonos = signal<Abono[]>([]);
  loading = signal(false);

  // --- Modo Calendario ---
  fechaCalDesde = signal('');
  fechaCalHasta = signal('');

  quincenaActual = computed(() => {
    const id = this.quincenaSeleccionada();
    return this.quincenas.find(q => q.id === id) || this.quincenas[0];
  });

  periodoLabel = computed(() => this.quincenaActual().label);
  tipoPeriodo = computed(() => this.quincenaActual().tipo);

  fechaEfectivaDesde = computed(() => {
    const extra = this.fechaDesde();
    const q = this.quincenaActual();
    return (extra && extra > q.desde) ? extra : q.desde;
  });

  fechaEfectivaHasta = computed(() => {
    const extra = this.fechaHasta();
    const q = this.quincenaActual();
    return (extra && extra < q.hasta) ? extra : q.hasta;
  });

  basicoProporcional = computed(() => {
    if (this.tipoComision() !== 'con_basico') return 0;
    return Math.round(BASICO / 2);
  });

  aplicaBono = computed(() => this.tipoPeriodo() === '2da_quincena');

  // Abonos filtrados por la quincena seleccionada
  abonosFiltrados = computed(() => {
    const desde = this.fechaEfectivaDesde();
    const hasta = this.fechaEfectivaHasta();
    return this.allAbonos().filter(a => {
      if (!a.fecha) return false;
      return a.fecha >= desde && a.fecha <= hasta;
    });
  });

  // Para bonos con_basico: abonos del mes completo
  abonosMesCompleto = computed(() => {
    const q = this.quincenaActual();
    const parts = q.id.split('-');
    const year = parts[0];
    const month = parts[1];
    const mesDesde = `${year}-${month}-01`;
    const ultimoDia = new Date(parseInt(year), parseInt(month), 0).getDate();
    const mesHasta = `${year}-${month}-${String(ultimoDia).padStart(2, '0')}`;

    return this.allAbonos().filter(a => {
      if (!a.fecha) return false;
      return a.fecha >= mesDesde && a.fecha <= mesHasta;
    });
  });

  // Abonos agrupados por venta
  abonosAgrupados = computed(() => {
    const map = new Map<string, { venta: { id: string; nombre: string; paquete: string; monto: number }; abonos: Abono[] }>();
    for (const a of this.abonosFiltrados()) {
      if (!map.has(a.ventaId)) {
        map.set(a.ventaId, {
          venta: { id: a.ventaId, nombre: a.ventaNombreCompleto, paquete: a.ventaPaquete, monto: a.ventaMontoTotal },
          abonos: []
        });
      }
      map.get(a.ventaId)!.abonos.push(a);
    }
    return Array.from(map.values());
  });

  // Calendario agrupados
  abonosCalAgrupados = computed(() => {
    const map = new Map<string, { venta: { id: string; nombre: string; paquete: string; monto: number }; abonos: Abono[] }>();
    for (const a of this.abonosCalendario()) {
      if (!map.has(a.ventaId)) {
        map.set(a.ventaId, {
          venta: { id: a.ventaId, nombre: a.ventaNombreCompleto, paquete: a.ventaPaquete, monto: a.ventaMontoTotal },
          abonos: []
        });
      }
      map.get(a.ventaId)!.abonos.push(a);
    }
    return Array.from(map.values());
  });

  // Totales de la quincena
  totalIngresos = computed(() => this.abonosFiltrados().reduce((s, a) => s + a.monto, 0));
  totalComisiones = computed(() => this.abonosFiltrados().reduce((s, a) => s + a.comisionValor, 0));
  totalPago = computed(() => this.basicoProporcional() + this.totalComisiones());
  cantidadAbonos = computed(() => this.abonosFiltrados().length);

  // Ingreso NETO mensual para bonos: dinero ingresado (abonos pagados) menos 10% plano a todo (sin importar metodo).
  // Lo pendiente por pagar no se suma porque solo existen abonos de pagos ya recibidos.
  ingresoParaBono = computed(() => {
    return this.abonosMesCompleto().reduce((s, a) => s + (a.monto - Math.round(a.monto * 0.10)), 0);
  });

  bonoGanado = computed(() => {
    const ingreso = this.ingresoParaBono();
    let bono = 0;
    for (const nivel of BONOS_MENSUALES) {
      if (ingreso >= nivel.meta) bono = nivel.bono;
    }
    return bono;
  });

  bonoMetaActual = computed(() => {
    const ingreso = this.ingresoParaBono();
    let metaAlcanzada = '';
    for (const nivel of BONOS_MENSUALES) {
      if (ingreso >= nivel.meta) metaAlcanzada = `$${nivel.meta.toLocaleString('es-ES')}`;
    }
    return metaAlcanzada;
  });

  bonoSiguienteMeta = computed(() => {
    const ingreso = this.ingresoParaBono();
    for (const nivel of BONOS_MENSUALES) {
      if (ingreso < nivel.meta) {
        return { meta: nivel.meta, bono: nivel.bono, falta: nivel.meta - ingreso };
      }
    }
    return null;
  });

  bonosTabla = computed(() => BONOS_MENSUALES);

  comisionesTabla = computed(() => {
    return this.tipoComision() === 'con_basico' ? COMISIONES_CON_BASICO : COMISIONES_SIN_BASICO;
  });

  formatRange(min: number, max: number): string {
    if (max === Infinity) return `Mas de $${min.toLocaleString('es-ES')}`;
    if (min === 0) return `Hasta $${max.toLocaleString('es-ES')}`;
    return `$${min.toLocaleString('es-ES')} - $${max.toLocaleString('es-ES')}`;
  }

  bonoTipoLabel = computed(() => 'Mensual');

  bonoProgreso = computed(() => {
    const sig = this.bonoSiguienteMeta();
    if (!sig) return 100;
    const ingreso = this.ingresoParaBono();
    const idx = BONOS_MENSUALES.findIndex(b => b.meta === sig.meta);
    const metaAnterior = idx > 0 ? BONOS_MENSUALES[idx - 1].meta : 0;
    const rango = sig.meta - metaAnterior;
    const avance = ingreso - metaAnterior;
    return Math.max(0, Math.min(100, Math.round((avance / rango) * 100)));
  });

  bonoEfectivo = computed(() => {
    return this.aplicaBono() ? this.bonoGanado() : 0;
  });

  totalPagoConBono = computed(() => {
    return this.totalPago() + this.bonoEfectivo();
  });

  // --- Modo Calendario ---
  abonosCalendario = computed(() => {
    const desde = this.fechaCalDesde();
    const hasta = this.fechaCalHasta();
    if (!desde || !hasta) return [];
    return this.allAbonos().filter(a => {
      if (!a.fecha) return false;
      return a.fecha >= desde && a.fecha <= hasta;
    });
  });

  calDiasSeleccionados = computed(() => {
    const desde = this.fechaCalDesde();
    const hasta = this.fechaCalHasta();
    if (!desde || !hasta) return 0;
    const d1 = new Date(desde + 'T12:00:00');
    const d2 = new Date(hasta + 'T12:00:00');
    return Math.max(1, Math.round((d2.getTime() - d1.getTime()) / (1000 * 60 * 60 * 24)) + 1);
  });

  calBasicoProporcional = computed(() => {
    if (this.tipoComision() !== 'con_basico') return 0;
    const dias = this.calDiasSeleccionados();
    return Math.round((BASICO / 30) * dias);
  });

  calTotalAbonos = computed(() => this.abonosCalendario().length);
  calTotalMonto = computed(() => this.abonosCalendario().reduce((s, a) => s + a.monto, 0));
  calTotalComisiones = computed(() => this.abonosCalendario().reduce((s, a) => s + a.comisionValor, 0));

  calAplicaBono = computed(() => {
    const hasta = this.fechaCalHasta();
    if (!hasta) return false;
    const dia = parseInt(hasta.split('-')[2], 10);
    return dia >= 16;
  });

  calAbonosMesCompleto = computed(() => {
    const hasta = this.fechaCalHasta();
    if (!hasta) return [];
    const parts = hasta.split('-');
    const year = parts[0];
    const month = parts[1];
    const mesDesde = `${year}-${month}-01`;
    const ultimoDia = new Date(parseInt(year), parseInt(month), 0).getDate();
    const mesHasta = `${year}-${month}-${String(ultimoDia).padStart(2, '0')}`;
    return this.allAbonos().filter(a => {
      if (!a.fecha) return false;
      return a.fecha >= mesDesde && a.fecha <= mesHasta;
    });
  });

  calIngresoParaBono = computed(() => {
    return this.calAbonosMesCompleto().reduce((s, a) => s + (a.monto - Math.round(a.monto * 0.10)), 0);
  });

  calBonoGanado = computed(() => {
    const ingreso = this.calIngresoParaBono();
    let bono = 0;
    for (const nivel of BONOS_MENSUALES) {
      if (ingreso >= nivel.meta) bono = nivel.bono;
    }
    return bono;
  });

  calBonoEfectivo = computed(() => {
    return this.calAplicaBono() ? this.calBonoGanado() : 0;
  });

  calBonoSiguienteMeta = computed(() => {
    const ingreso = this.calIngresoParaBono();
    for (const nivel of BONOS_MENSUALES) {
      if (ingreso < nivel.meta) {
        return { meta: nivel.meta, bono: nivel.bono, falta: nivel.meta - ingreso };
      }
    }
    return null;
  });

  calBonoProgreso = computed(() => {
    const sig = this.calBonoSiguienteMeta();
    if (!sig) return 100;
    const ingreso = this.calIngresoParaBono();
    const idx = BONOS_MENSUALES.findIndex(b => b.meta === sig.meta);
    const metaAnterior = idx > 0 ? BONOS_MENSUALES[idx - 1].meta : 0;
    const rango = sig.meta - metaAnterior;
    const avance = ingreso - metaAnterior;
    return Math.max(0, Math.min(100, Math.round((avance / rango) * 100)));
  });

  calPorMetodo = computed(() => {
    const map = new Map<string, { cantidad: number; monto: number }>();
    for (const a of this.abonosCalendario()) {
      const entry = map.get(a.metodoPago) || { cantidad: 0, monto: 0 };
      entry.cantidad++;
      entry.monto += a.monto;
      map.set(a.metodoPago, entry);
    }
    return Array.from(map.entries()).map(([metodo, data]) => ({ metodo, ...data }));
  });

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

  deleteAbono(abono: Abono) {
    this.api.deleteAbono(abono.id).subscribe({
      next: () => {
        this.showSuccessAlert('Abono eliminado');
        this.loadAbonos();
      },
      error: () => this.showErrorAlert('Error al eliminar el abono')
    });
  }

  // ── Editar abono ──
  editingAbono = signal<Abono | null>(null);
  editMonto = signal(0);
  editFecha = signal('');
  editMetodo = signal('');
  savingEdit = signal(false);

  editAbonoIsValid = computed(() => {
    return this.editMonto() > 0 && !!this.editFecha() && !!this.editMetodo();
  });

  openEditAbono(abono: Abono) {
    this.editingAbono.set(abono);
    this.editMonto.set(abono.monto);
    this.editFecha.set(abono.fecha);
    this.editMetodo.set(abono.metodoPago);
  }

  cancelEditAbono() {
    this.editingAbono.set(null);
    this.savingEdit.set(false);
  }

  saveEditAbono() {
    const abono = this.editingAbono();
    if (!abono || !this.editAbonoIsValid()) return;
    this.savingEdit.set(true);
    this.api.updateAbono(abono.id, {
      monto: this.editMonto(),
      fecha: this.editFecha(),
      metodoPago: this.editMetodo()
    }).subscribe({
      next: () => {
        this.savingEdit.set(false);
        this.editingAbono.set(null);
        this.showSuccessAlert('Abono actualizado y comisiones recalculadas');
        this.loadAbonos();
      },
      error: (err) => {
        this.savingEdit.set(false);
        this.showErrorAlert(err?.error?.error || 'Error al actualizar el abono');
      }
    });
  }

  ngOnInit() {
    this.loadAbonos();
  }

  private loadAbonos() {
    this.loading.set(true);
    this.api.getAbonosByUser().subscribe({
      next: (abonos) => {
        this.allAbonos.set(abonos || []);
        this.loading.set(false);
      },
      error: () => this.loading.set(false)
    });
  }

  onQuincenaChange(event: Event) {
    this.quincenaSeleccionada.set((event.target as HTMLSelectElement).value);
    this.fechaDesde.set('');
    this.fechaHasta.set('');
  }

  setModo(modo: 'quincena' | 'calendario') {
    this.modoVista.set(modo);
  }

  private buildQuincenas(): Quincena[] {
    const quincenas: Quincena[] = [];
    const now = new Date();
    const currentDay = now.getDate();
    const meses = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];

    for (let i = 0; i < 13; i++) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const year = d.getFullYear();
      const month = d.getMonth();
      const mm = String(month + 1).padStart(2, '0');
      const ultimoDia = new Date(year, month + 1, 0).getDate();
      const mesLabel = meses[month];

      // Para el mes actual, poner primero la quincena en la que estamos
      if (i === 0 && currentDay <= 15) {
        quincenas.push({
          id: `${year}-${mm}-q1`,
          label: `${mesLabel} ${year} (1ra quincena: 1-15)`,
          desde: `${year}-${mm}-01`,
          hasta: `${year}-${mm}-15`,
          tipo: '1ra_quincena'
        });
        quincenas.push({
          id: `${year}-${mm}-q2`,
          label: `${mesLabel} ${year} (2da quincena: 16-${ultimoDia})`,
          desde: `${year}-${mm}-16`,
          hasta: `${year}-${mm}-${ultimoDia}`,
          tipo: '2da_quincena'
        });
      } else {
        quincenas.push({
          id: `${year}-${mm}-q2`,
          label: `${mesLabel} ${year} (2da quincena: 16-${ultimoDia})`,
          desde: `${year}-${mm}-16`,
          hasta: `${year}-${mm}-${ultimoDia}`,
          tipo: '2da_quincena'
        });
        quincenas.push({
          id: `${year}-${mm}-q1`,
          label: `${mesLabel} ${year} (1ra quincena: 1-15)`,
          desde: `${year}-${mm}-01`,
          hasta: `${year}-${mm}-15`,
          tipo: '1ra_quincena'
        });
      }
    }
    return quincenas;
  }

  private getDefaultQuincena(): string {
    const now = new Date();
    const mm = String(now.getMonth() + 1).padStart(2, '0');
    const day = now.getDate();
    const year = now.getFullYear();
    if (day <= 15) return `${year}-${mm}-q1`;
    return `${year}-${mm}-q2`;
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

  calcTotalPagado(grupo: { abonos: Abono[] }): number {
    return grupo.abonos.reduce((s, a) => s + a.monto, 0);
  }

  // Suma del 30% sobre los abonos pagados con Addi
  calcDescuentoAddi(grupo: { abonos: Abono[] }): number {
    return grupo.abonos
      .filter(a => a.metodoPago === 'Addi')
      .reduce((s, a) => s + Math.round(a.monto * 0.30), 0);
  }

  // Suma del 10% sobre los abonos pagados con cualquier otro metodo
  calcDescuento10(grupo: { abonos: Abono[] }): number {
    return grupo.abonos
      .filter(a => a.metodoPago !== 'Addi')
      .reduce((s, a) => s + Math.round(a.monto * 0.10), 0);
  }

  calcBaseComisionable(grupo: { venta: { monto: number }; abonos: Abono[] }): number {
    return grupo.abonos.reduce((s, a) => {
      const pct = a.metodoPago === 'Addi' ? 0.30 : 0.10;
      return s + Math.max(0, a.monto - Math.round(a.monto * pct));
    }, 0);
  }

  calcComisionEstimada(grupo: { venta: { monto: number }; abonos: Abono[] }): number {
    const base = this.calcBaseComisionable(grupo);
    const pct = grupo.abonos[0]?.comisionPorcentaje || 0;
    return Math.round(base * pct);
  }

  formatPct(val: number): string {
    return (val * 100).toFixed(0) + '%';
  }
}
